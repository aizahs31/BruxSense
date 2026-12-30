package app.signalstudio.monitor;

import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.StandardOpenOption;
import java.util.Arrays;

public final class NativeTest {
    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }
    private static byte[] frame(boolean burst, int mode, int missed) {
        ByteBuffer packet = ByteBuffer.allocate(172).order(ByteOrder.LITTLE_ENDIAN);
        packet.putInt(missed).putInt(0).putInt(mode);
        for (int i=0; i<80; i++) packet.putShort((short)(2048 + (burst ? (i%2==0 ? 1000 : -1000) : 0)));
        return packet.array();
    }
    private static void detection() {
        SignalDetector d = new SignalDetector();
        byte[] high = frame(true,0,0), quiet = frame(false,0,0);
        check(!d.accept(new byte[171],0));
        check(!d.accept(frame(true,2,0),0));
        byte[] bad = quiet.clone();
        bad[171] = 16;
        check(!d.accept(bad,0));
        check(d.accept(quiet,0) && d.rms==0 && !d.crossed);
        for (int i=1; i<=4; i++) check(d.accept(high,40*i) && d.crossed==(i==4));
        check(d.rms>950 && d.rms<1000);
        for (int t=200;t<=4200;t+=40) check(d.accept(high,t) && !d.crossed);
        check(d.accept(quiet,4240) && !d.crossed);
        for (int i=1; i<=4; i++) check(d.accept(high,4240+40*i) && d.crossed==(i==4));
        for (int t=4440;t<5040;t+=40) check(d.accept(t<4800?quiet:high,t) && !d.crossed);
        check(d.accept(frame(true,0,1),5080) && d.gap && !d.crossed);
        check(d.accept(frame(true,0,1),8000) && d.gap && !d.crossed);
        check(d.accept(frame(true,1,1),8040) && d.sourceChanged && !d.crossed);
        for (int i=1;i<=3;i++) check(d.accept(frame(true,1,1),8040+i*40) && d.crossed==(i==3));
    }
    private static void recordings() throws IOException {
        File root = Files.createTempDirectory("signal-studio-").toFile();
        CaptureArchive a = new CaptureArchive(root);
        byte[] sample = frame(true,1,3);
        a.start(55);
        check(!a.expired(300054) && a.expired(300055));
        for(int i=0;i<251;i++)a.append(1719000000000L+i,100.125,sample);
        check(a.pending().isEmpty());
        a.finish(true);
        File partial=a.pending().get(0);
        check(partial.getName().endsWith(".part"));
        Files.write(partial.toPath(),new byte[9],StandardOpenOption.APPEND);
        CaptureArchive fresh = new CaptureArchive(root);
        String key=fresh.pending().get(0).getName();
        check(fresh.read(key,0).length==250*188);
        ByteBuffer buf = ByteBuffer.wrap(fresh.read(key,250));
        check(buf.getLong()==1719000000250L && buf.getDouble()==100.125);
        byte[] original=new byte[172];
        buf.get(original);
        check(Arrays.equals(sample,original) && !buf.hasRemaining());
        for(String invalid : new String[]{"../"+key,"",null,"abc.done"}){
            try {fresh.checked(invalid);throw new AssertionError();}catch(IOException expected){}
        }
        check(fresh.checked(key).delete());
        a.start(0);
        for(int i=0;i<7501;i++)a.append(1000L+i*40,99,sample);
        check(!a.active() && a.count==7500 && a.pending().size()==1);
        File full=a.pending().get(0);
        check(full.length()==188*7500 && full.getName().endsWith(".done"));
        check(a.checked(full.getName()).delete());
        a.start(0);
        a.finish(true);
        check(a.pending().isEmpty() && a.folder.delete() && root.delete());
    }
    public static void main(String[] args) throws Exception {
        detection();
        recordings();
        System.out.println("Native detection, timing, capture, recovery, pagination and 5-minute limit passed");
    }
}
