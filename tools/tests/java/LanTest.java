// Desktop test of the Android LAN layer (platform/android/java/app/vibecraft/Lan.java): discovery, join, messages
// both ways, a large message, disconnect. Run by tools/check.sh:
//   javac -d build/lantest platform/android/java/app/vibecraft/Lan.java tools/tests/java/LanTest.java && java -cp build/lantest LanTest
import app.vibecraft.Lan;
import java.net.InetAddress;
import java.util.*;

public class LanTest {
  static int fails = 0;
  static void ok(boolean c, String m) { System.out.println((c ? "ok   " : "FAIL ") + m); if (!c) fails++; }
  static String waitFor(Lan l, String prefix, List<String> seen) throws Exception {
    for (int i = 0; i < 300; i++) {
      for (String e : l.poll().split("\n")) if (!e.isEmpty()) seen.add(e);
      for (Iterator<String> it = seen.iterator(); it.hasNext(); ) { String e = it.next(); if (e.startsWith(prefix)) { it.remove(); return e; } }
      Thread.sleep(10);
    }
    return null;
  }
  public static void main(String[] a) throws Exception {
    int dport = 18125 + new Random().nextInt(1000);
    Lan host = new Lan("Host Phone"), guest = new Lan("guest");
    host.discoveryPort = guest.discoveryPort = dport;
    guest.extraProbes.add(InetAddress.getByName("127.0.0.1"));
    int port = host.host("fp123");
    ok(port > 0, "host listens on port " + port);
    guest.discover(600); Thread.sleep(800);
    String found = guest.found();
    ok(found.contains("\"port\":" + port) && found.contains("\"fp\":\"fp123\"") && found.contains("Host_Phone"), "discovery finds the host: " + found);
    ok(guest.join("127.0.0.1", port), "guest joins");
    List<String> hs = new ArrayList<>(), gs = new ArrayList<>();
    String open = waitFor(host, "o ", hs);
    ok(open != null, "host sees the connection: " + open);
    int id = Integer.parseInt(open.split(" ")[1]);
    guest.send(0, Base64.getEncoder().encodeToString("hello".getBytes()));
    String m = waitFor(host, "m " + id + " ", hs);
    ok(m != null && new String(Base64.getDecoder().decode(m.split(" ")[2])).equals("hello"), "guest -> host message arrives");
    byte[] big = new byte[3 << 20]; new Random(1).nextBytes(big);
    for (int i = 0; i < 5; i++) host.send(id, Base64.getEncoder().encodeToString(new byte[] { (byte) i }));
    host.send(id, Base64.getEncoder().encodeToString(big));
    boolean order = true; for (int i = 0; i < 5; i++) { String e = waitFor(guest, "m 0 ", gs); order &= e != null && Base64.getDecoder().decode(e.split(" ")[2])[0] == i; }
    String bm = waitFor(guest, "m 0 ", gs);
    ok(order && bm != null && Arrays.equals(Base64.getDecoder().decode(bm.split(" ")[2]), big), "host -> guest: 5 small messages in order, then a 3 MB message intact");
    guest.close(0);
    ok(waitFor(host, "c " + id, hs) != null && waitFor(guest, "c 0", gs) != null, "closing reaches both sides");
    host.stop();
    Lan late = new Lan("late"); late.discoveryPort = dport; late.extraProbes.add(InetAddress.getByName("127.0.0.1"));
    late.discover(400); Thread.sleep(600);
    ok(late.found().equals("[]"), "a stopped host no longer answers");
    System.out.println(fails == 0 ? "all passed" : fails + " FAILED"); System.exit(fails == 0 ? 0 : 1);
  }
}
