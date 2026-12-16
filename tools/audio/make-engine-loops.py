"""Motor döngüleri (D-81): Freesound CC0 önizleme kayıtlarından kesintisiz döngü üretir.
Kaynaklar (hepsi CC0 1.0):
  454201 kyles  "speed boat outboard motors low gear bubbling gurgle"  -> outboard_idle
  637744 kyles  "outboard motor boat onboard high speed"               -> outboard_run
  451400 kyles  "fishing boat onboard engine idle and rev"             -> diesel_idle
  35499  Bansemer "Diesel motor on Fishing Boat"                        -> diesel_run
Kullanım: kayıtları (https://freesound.org/s/<id>/) indirip klasöre koy, sonra
  python3 tools/audio/make-engine-loops.py public/audio <kayit-klasoru>
Çıkış: başında ve sonunda LOOP_MARGIN (0.15 s) payı olan mono 80 kbps mp3; döngü aralığı [0.15, 0.15+L].
"""
import numpy as np, subprocess, sys
SR=32000; M=0.15; X=0.6  # kenar payı, çapraz geçiş (s)
def load(f,t0,dur):
    raw=subprocess.run(['ffmpeg','-v','error','-ss',str(t0),'-t',str(dur),'-i',f,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.float32).astype(np.float64)
def make(src,t0,L,out,hp=40):
    x=load(src,t0,L+X)
    n=int(L*SR); k=int(X*SR)
    y=x[:n].copy()
    a=np.linspace(0,np.pi/2,k)
    # kuyruğu (x[n:n+k]) başa eşit güçle karıştır → y[-1]→y[0] süreklidir
    y[:k]=x[:k]*np.sin(a)+x[n:n+k]*np.cos(a)
    y=y-np.mean(y)
    y=y/np.sqrt(np.mean(y**2))*0.18   # aynı RMS
    y=np.clip(y,-0.98,0.98)
    m=int(M*SR)
    z=np.concatenate([y[-m:],y,y[:m]]).astype(np.float32)
    p=subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-af',f'highpass=f={hp}','-c:a','libmp3lame','-b:a','80k',out],input=z.tobytes())
    print(out, L, 'ok' if p.returncode==0 else 'FAIL')
o=sys.argv[1]; d=sys.argv[2].rstrip('/')+'/'
make(d+'454201_612689-hq.mp3',54.9,5.0,o+'/outboard_idle.mp3')
make(d+'637744_612689-hq.mp3',105.4,6.0,o+'/outboard_run.mp3')
make(d+'451400_612689-hq.mp3',56.9,5.0,o+'/diesel_idle.mp3')
make(d+'35499_341440-hq.mp3',9.7,6.0,o+'/diesel_run.mp3')
