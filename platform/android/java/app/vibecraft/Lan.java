package app.vibecraft;

import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;

/**
 * Local network multiplayer (one Wi-Fi), exposed to the page as window.Lan (client/net/lan.js).
 * Plain Java (no Android classes) so it can be tested on a desktop JVM: tools/tests/LanTest.java.
 *
 * Discovery (UDP, port DISCOVERY_PORT): a starting player broadcasts "VCQ1"; every host answers
 *   "VCH1 <tcpPort> <protocolFingerprint> <name>" to the sender. The page joins the first host with its own fingerprint.
 * Game traffic (TCP): each message is a 4-byte big-endian length + the encoded protocol message (the same bytes the
 *   worker and WebSocket transports carry). The host's page relays them to its server worker.
 * The page polls events (poll()): "o <id> <ip>" connection opened, "m <id> <base64>" message, "c <id>" closed.
 *   On a joining device the host connection is id 0.
 * No lambdas: the build's dex step (dx) does not desugar them, and Android has no LambdaMetafactory at runtime.
 * Threads: one accept thread, one reader and one writer thread per connection, one UDP responder; the page's calls
 * only enqueue, so a slow peer never blocks the game.
 */
public class Lan {
  public static final int DISCOVERY_PORT = 8125, GAME_PORT = 8124, MAX_MESSAGE = 16 << 20;
  private final ConcurrentLinkedQueue<String> events = new ConcurrentLinkedQueue<>();
  private final Map<Integer, Conn> conns = new ConcurrentHashMap<>();
  private final List<String> found = Collections.synchronizedList(new ArrayList<String>());
  private int nextId = 1;
  private ServerSocket server;
  private DatagramSocket responder;
  private volatile boolean hosting;
  private final String name;
  /** extra addresses to probe besides broadcast (tests use 127.0.0.1) */
  public List<InetAddress> extraProbes = new ArrayList<>();
  public int discoveryPort = DISCOVERY_PORT;

  public Lan(String name) { this.name = name.replaceAll("[\\s\\x00-\\x1f]+", "_"); }

  private class Conn {
    final int id; final Socket s; final BlockingQueue<byte[]> out = new LinkedBlockingQueue<>(); volatile boolean open = true;
    Conn(int id, Socket s) throws IOException {
      this.id = id; this.s = s; s.setTcpNoDelay(true);
      final DataInputStream in = new DataInputStream(new BufferedInputStream(s.getInputStream()));
      final DataOutputStream o = new DataOutputStream(new BufferedOutputStream(s.getOutputStream()));
      thread("lan-read-" + id, new Runnable() { public void run() {
        try {
          while (open) {
            int n = in.readInt(); if (n < 0 || n > MAX_MESSAGE) break;
            byte[] b = new byte[n]; in.readFully(b);
            events.add("m " + id + " " + Base64.getEncoder().encodeToString(b));
          }
        } catch (IOException e) { /* closed */ }
        close();
      }});
      thread("lan-write-" + id, new Runnable() { public void run() {
        try {
          while (open) {
            byte[] b = out.poll(1, TimeUnit.SECONDS); if (b == null) continue;
            o.writeInt(b.length); o.write(b);
            while ((b = out.poll()) != null) { o.writeInt(b.length); o.write(b); }   // batch what is waiting, one flush
            o.flush();
          }
        } catch (Exception e) { /* closed */ }
        close();
      }});
    }
    void close() {
      synchronized (this) { if (!open) return; open = false; }
      try { s.close(); } catch (IOException e) { }
      conns.remove(id); events.add("c " + id);
    }
  }

  private static void thread(String name, Runnable r) { Thread t = new Thread(r, name); t.setDaemon(true); t.start(); }

  // ---- called by the page -------------------------------------------------------------------------------------------

  public String name() { return name; }

  /** start looking for hosts; results arrive in found() over the next ~second */
  public void discover(final int ms) {
    found.clear();
    thread("lan-discover", new Runnable() { public void run() {
      try (DatagramSocket ds = new DatagramSocket()) {
        ds.setBroadcast(true); ds.setSoTimeout(100);
        byte[] q = "VCQ1".getBytes("UTF-8");
        long end = System.currentTimeMillis() + ms, nextProbe = 0;
        Set<String> seen = new HashSet<>();
        while (System.currentTimeMillis() < end) {
          if (System.currentTimeMillis() >= nextProbe) {   // probe 3 times: a broadcast can get lost on Wi-Fi
            nextProbe = System.currentTimeMillis() + ms / 3;
            for (InetAddress a : probeAddresses()) try { ds.send(new DatagramPacket(q, q.length, a, discoveryPort)); } catch (IOException e) { }
          }
          DatagramPacket p = new DatagramPacket(new byte[512], 512);
          try { ds.receive(p); } catch (SocketTimeoutException e) { continue; }
          String[] r = new String(p.getData(), 0, p.getLength(), "UTF-8").split(" ", 4);
          if (r.length < 4 || !r[0].equals("VCH1")) continue;
          String ip = p.getAddress().getHostAddress(), key = ip + ":" + r[1];
          if (seen.add(key)) found.add("{\"ip\":\"" + ip + "\",\"port\":" + Integer.parseInt(r[1]) + ",\"fp\":\"" + json(r[2]) + "\",\"name\":\"" + json(r[3]) + "\"}");
        }
      } catch (Exception e) { events.add("e discover " + e); }
    }});
  }
  public String found() { synchronized (found) { return "[" + String.join(",", found) + "]"; } }

  /** become a host: accept players on the game port and answer discovery; returns the port or -1 */
  public synchronized int host(final String fingerprint) {
    if (hosting) return server.getLocalPort();
    try {
      try { server = new ServerSocket(GAME_PORT); } catch (IOException busy) { server = new ServerSocket(0); }
      responder = new DatagramSocket(null); responder.setReuseAddress(true); responder.setBroadcast(true);
      responder.bind(new InetSocketAddress(discoveryPort));
    } catch (IOException e) { events.add("e host " + e); return -1; }
    hosting = true;
    final int port = server.getLocalPort();
    thread("lan-accept", new Runnable() { public void run() {
      while (hosting) try {
        Socket s = server.accept(); int id;
        synchronized (Lan.this) { id = nextId++; }
        conns.put(id, new Conn(id, s));
        events.add("o " + id + " " + s.getInetAddress().getHostAddress());
      } catch (IOException e) { if (!hosting) break; }
    }});
    thread("lan-respond", new Runnable() { public void run() {
      try {
        byte[] reply = ("VCH1 " + port + " " + fingerprint + " " + name).getBytes("UTF-8");
        while (hosting) {
          DatagramPacket p = new DatagramPacket(new byte[64], 64);
          responder.receive(p);
          if (new String(p.getData(), 0, p.getLength(), "UTF-8").equals("VCQ1"))
            responder.send(new DatagramPacket(reply, reply.length, p.getAddress(), p.getPort()));
        }
      } catch (IOException e) { /* stopped */ }
    }});
    return port;
  }

  /** join a host: its connection becomes id 0; false if it can't be reached */
  public boolean join(String ip, int port) {
    try {
      Socket s = new Socket(); s.connect(new InetSocketAddress(ip, port), 2500);
      conns.put(0, new Conn(0, s)); return true;
    } catch (IOException e) { events.add("e join " + e); return false; }
  }

  public void send(int id, String b64) { Conn c = conns.get(id); if (c != null && c.open) c.out.add(Base64.getDecoder().decode(b64)); }
  public void close(int id) { Conn c = conns.get(id); if (c != null) c.close(); }

  /** everything that happened since the last poll, one event per line ("" if nothing) */
  public String poll() {
    StringBuilder sb = new StringBuilder(); String e;
    while ((e = events.poll()) != null) { if (sb.length() > 0) sb.append('\n'); sb.append(e); }
    return sb.toString();
  }

  /** the addresses others can use to join this device (shown in the game) */
  public String addresses() {
    List<String> out = new ArrayList<>();
    try { for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
      if (!ni.isUp() || ni.isLoopback()) continue;
      for (InterfaceAddress a : ni.getInterfaceAddresses()) if (a.getAddress() instanceof Inet4Address) out.add(a.getAddress().getHostAddress());
    } } catch (SocketException e) { }
    return String.join(",", out);
  }

  public synchronized void stop() {
    hosting = false;
    try { if (server != null) server.close(); } catch (IOException e) { }
    if (responder != null) responder.close();
    for (Conn c : new ArrayList<>(conns.values())) c.close();
  }

  private List<InetAddress> probeAddresses() {
    List<InetAddress> out = new ArrayList<>(extraProbes);
    try {
      out.add(InetAddress.getByName("255.255.255.255"));
      for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
        if (!ni.isUp() || ni.isLoopback()) continue;
        for (InterfaceAddress a : ni.getInterfaceAddresses()) if (a.getBroadcast() != null) out.add(a.getBroadcast());
      }
    } catch (Exception e) { }
    return out;
  }
  private static String json(String s) { return s.replace("\\", "\\\\").replace("\"", "\\\""); }
}
