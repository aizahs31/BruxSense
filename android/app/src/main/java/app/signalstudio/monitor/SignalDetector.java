package app.signalstudio.monitor;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

// Plain Java so the same decoding and hold/cooldown rules can be tested
// without an Android emulator. Time arguments are monotonic milliseconds.
final class SignalDetector {
    int threshold = 350, hold = 160, cooldown = 4000;
    private double base = Double.NaN;
    private int above;
    private long next;
    private boolean latched;
    double rms;
    long last = -1;
    int missed, lost, mode = -1;
    boolean crossed, gap, sourceChanged;

    void reset() {
        base = Double.NaN;
        above = 0;
        latched = false;
        last = -1;
    }

    boolean accept(byte[] bytes, long now) {
        if (bytes.length != 172) return false;
        ByteBuffer b = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        int ticks = b.getInt(), losses = b.getInt(), source = b.getInt();
        if (source != 0 && source != 1) return false;
        for (int i = 12; i < 172; i += 2) if ((b.getShort(i) & 65535) > 4095) return false;
        sourceChanged = mode >= 0 && source != mode;
        gap = last >= 0 && (ticks != missed || losses != lost || now - last > 500);
        if (sourceChanged || gap) reset();
        if (sourceChanged) next = 0;
        mode = source;
        missed = ticks;
        lost = losses;
        last = now;
        double sum = 0;
        while (b.hasRemaining()) {
            double x = b.getShort();
            if (Double.isNaN(base)) base = x;
            base += .02 * (x - base);
            sum += (x - base) * (x - base);
        }
        rms = Math.sqrt(sum / 80);
        crossed = false;
        if (rms < threshold) {
            above = 0;
            latched = false;
        } else {
            above = Math.min(above + 40, 1000);
            if (!latched && above >= hold && now >= next) {
                crossed = latched = true;
                next = now + cooldown;
            }
        }
        return true;
    }
}
