package app.vibecraft;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;

/** Problem reports: kept in the app's cache (the last 5) and readable only for the app the player shares one with. */
public class Reports extends ContentProvider {
  static final String AUTHORITY = "app.vibecraft.reports";
  private static File dir(Context c) { File d = new File(c.getCacheDir(), "reports"); d.mkdirs(); return d; }
  static Uri save(Context c, String name, String text) throws IOException {
    File d = dir(c); File[] old = d.listFiles();
    if (old != null && old.length >= 5) { File first = old[0]; for (int i = 1; i < old.length; i++) if (old[i].lastModified() < first.lastModified()) first = old[i]; first.delete(); }
    String safe = name.replaceAll("[^A-Za-z0-9._-]", "_"); FileOutputStream o = new FileOutputStream(new File(d, safe));
    try { o.write(text.getBytes("UTF-8")); } finally { o.close(); }
    return Uri.parse("content://" + AUTHORITY + "/" + safe);
  }
  private File file(Uri u) throws FileNotFoundException {
    File f = new File(dir(getContext()), new File(String.valueOf(u.getLastPathSegment())).getName());
    if (!f.isFile()) throw new FileNotFoundException(u.toString());
    return f;
  }
  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri u) { return "application/json"; }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY); }
  @Override public Cursor query(Uri u, String[] cols, String sel, String[] args, String order) {
    if (cols == null) cols = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
    MatrixCursor c = new MatrixCursor(cols, 1); Object[] row = new Object[cols.length];
    try { File f = file(u); for (int i = 0; i < cols.length; i++) row[i] = OpenableColumns.DISPLAY_NAME.equals(cols[i]) ? (Object) f.getName() : OpenableColumns.SIZE.equals(cols[i]) ? (Object) Long.valueOf(f.length()) : null; c.addRow(row); } catch (FileNotFoundException e) { }
    return c;
  }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String s, String[] a) { return 0; }
  @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
