package app.signalstudio.monitor;

import java.io.BufferedOutputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

// Fixed-size records let the UI recover a recording after a process kill.
// Each row is a big-endian phone timestamp and RMS followed by the original
// 172-byte little-endian board packet. Only complete rows are imported.
final class CaptureArchive {
    static final int ROW = 188, MAX = 7500, PAGE = 250;
    final File folder;
    private File file;
    private DataOutputStream out;
    private long started;
    int count;

    CaptureArchive(File root) { folder = new File(root, "signal-captures"); }

    boolean active() { return out != null; }

    void start(long now) throws IOException {
        if (active()) throw new IOException("Already recording.");
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Storage unavailable.");
        file = new File(folder, UUID.randomUUID() + ".part");
        count = 0;
        started = now;
        out = new DataOutputStream(new BufferedOutputStream(new FileOutputStream(file)));
    }

    boolean expired(long now) { return active() && now - started >= 300000; }

    void append(long wall, double rms, byte[] frame) throws IOException {
        if (!active()) return;
        if (frame.length != 172) throw new IOException("Malformed frame.");
        out.writeLong(wall);
        out.writeDouble(rms);
        out.write(frame);
        if (++count % 25 == 0) out.flush();
        if (count == MAX) finish(false);
    }

    void finish(boolean interrupted) throws IOException {
        if (!active()) return;
        DataOutputStream stream = out;
        out = null;
        try { stream.close(); }
        finally {
            if (file.length() < ROW) file.delete();
        }
        if (!interrupted && file.exists()) {
            File completed = new File(folder,file.getName().replace(".part",".done"));
            if (!file.renameTo(completed)) throw new IOException("Could not finalize recording.");
        }
    }

    private boolean valid(File item) {
        return item.getName().matches("[0-9a-f-]{36}[.](part|done)") && item.isFile() &&
                !item.equals(active() ? file : null);
    }

    List<File> pending() {
        List<File> result = new ArrayList<>();
        File[] files = folder.listFiles();
        if (files != null) for (File f : files) {
            if (!valid(f)) continue;
            if (f.length() >= ROW) result.add(f);
            else f.delete();
        }
        return result;
    }

    File checked(String key) throws IOException {
        if (key == null || key.contains("/") || key.contains("\\")) throw new IOException("Invalid ID.");
        File item = new File(folder,key);
        if (!valid(item)) throw new IOException("Recording unavailable.");
        return item;
    }

    byte[] read(String key,int offset) throws IOException {
        File item = checked(key);
        long rows = item.length() / ROW;
        if (offset < 0 || offset >= rows || rows > MAX) throw new IOException("Invalid page.");
        try (RandomAccessFile in = new RandomAccessFile(item,"r")) {
            byte[] data = new byte[(int)Math.min(rows - offset,PAGE) * ROW];
            in.seek((long)offset * ROW);
            in.readFully(data);
            return data;
        }
    }
}
