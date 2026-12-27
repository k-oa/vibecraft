// Exercise the Android LAN transport on a desktop JVM.
import app.vibecraft.Lan;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Iterator;
import java.util.List;
import java.util.Random;

public class LanTest {
  private static final String VERSION = "fp123";
  private static final int LARGE_MESSAGE_SIZE = 3 << 20;

  private static void check(boolean condition, String description) {
    if (!condition) throw new AssertionError(description);
    System.out.println("ok   " + description);
  }

  // Retain unrelated events so waiting for one message cannot swallow another.
  private static class Phone {
    final Lan lan;
    final List<String> pending = new ArrayList<>();

    Phone(String name, int port) throws Exception {
      lan = new Lan(name);
      lan.discoveryPort = port;
      lan.extraProbes.add(InetAddress.getByName("127.0.0.1"));
    }

    String await(String prefix) throws InterruptedException {
      for (int attempt = 0; attempt < 300; attempt++) {
        for (String event : lan.poll().split("\n")) {
          if (!event.isEmpty()) pending.add(event);
        }
        for (Iterator<String> it = pending.iterator(); it.hasNext();) {
          String event = it.next();
          if (event.startsWith(prefix)) {
            it.remove();
            return event.substring(prefix.length());
          }
        }
        Thread.sleep(10);
      }
      throw new AssertionError("Timed out waiting for " + prefix + " with pending events " + pending);
    }

    byte[] receive(int connection) throws InterruptedException {
      return Base64.getDecoder().decode(await("m " + connection + " ").split(" ")[0]);
    }

    void send(int connection, byte[] bytes) {
      lan.send(connection, Base64.getEncoder().encodeToString(bytes));
    }

    String discover(int milliseconds) throws InterruptedException {
      lan.discover(milliseconds);
      Thread.sleep(milliseconds + 200);
      return lan.found();
    }
  }

  private static void checkMessages(Phone host, Phone guest, int connection) throws Exception {
    byte[] greeting = "hello".getBytes(StandardCharsets.UTF_8);
    guest.send(0, greeting);
    check(Arrays.equals(host.receive(connection), greeting), "Host receives the greeting");

    byte[] payload = new byte[LARGE_MESSAGE_SIZE];
    new Random(1).nextBytes(payload);
    for (byte i = 0; i < 5; i++) host.send(connection, new byte[] {i});
    host.send(connection, payload);
    for (byte i = 0; i < 5; i++) {
      check(Arrays.equals(guest.receive(0), new byte[] {i}), "Ordered delivery of packet " + i);
    }
    check(Arrays.equals(guest.receive(0), payload), "The 3 MiB packet arrives intact");
  }

  public static void main(String[] args) throws Exception {
    int discoveryPort = 18125 + new Random().nextInt(1000);
    Phone host = new Phone("Host Phone", discoveryPort);
    Phone guest = new Phone("guest", discoveryPort);
    try {
      int port = host.lan.host(VERSION);
      check(port > 0, "Host listens on port " + port);
      String found = guest.discover(600);
      check(found.contains("\"port\":" + port) && found.contains("\"fp\":\"" + VERSION + "\"")
          && found.contains("Host_Phone"), "Discovery finds the expected host");
      check(guest.lan.join("127.0.0.1", port), "Guest connects");
      int connection = Integer.parseInt(host.await("o ").split(" ")[0]);
      checkMessages(host, guest, connection);
      guest.lan.close(0);
      host.await("c " + connection);
      guest.await("c 0");
      System.out.println("ok   Both peers observe disconnect");
    } finally {
      guest.lan.stop();
      host.lan.stop();
    }
    Phone late = new Phone("late", discoveryPort);
    try {
      check(late.discover(400).equals("[]"), "Stopped host disappears from discovery");
    } finally {
      late.lan.stop();
    }
  }
}
