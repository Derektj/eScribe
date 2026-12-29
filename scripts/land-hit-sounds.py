# Land hit sounds: crash, bump and pass (whoosh). numpy + ffmpeg.
# Run from this folder, then copy the .m4a files to
# frontend/assets/sounds/salihub/land/.
import numpy as np, wave, subprocess, sys
SR=44100
rng=np.random.default_rng(7)
def lp(x,a):
    y=np.empty_like(x); s=0.0
    for i,v in enumerate(x): s+=a*(v-s); y[i]=s
    return y
def save(name,x):
    x=x/np.max(np.abs(x))*0.9
    d=(x*32767).astype(np.int16)
    with wave.open(f'./{name}.wav','wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(d.tobytes())
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f'./{name}.wav','-c:a','aac','-b:a','96k',f'./{name}.m4a'],check=True)
# crash: thump + metallic crunch + debris rattle
t=np.arange(int(SR*0.9))/SR
thump=np.sin(2*np.pi*(70-30*t)*t)*np.exp(-t*9)
noise=rng.standard_normal(len(t))
crunch=lp(noise,0.35)*np.exp(-t*7)
metal=sum(np.sin(2*np.pi*f*t+rng.random()*6)*np.exp(-t*(10+i*3)) for i,f in enumerate([410,733,1190,1730,2410]))*0.25
rattle=np.zeros_like(t)
for k in range(14):
    s=int(SR*(0.08+rng.random()*0.6)); n=int(SR*0.02)
    if s+n<len(t): rattle[s:s+n]+=rng.standard_normal(n)*np.exp(-np.arange(n)/300)*0.4*(1-s/len(t))
save('crash',thump*1.2+crunch*0.9+metal+lp(rattle,0.5))
# bump: short body thud + small knock
t=np.arange(int(SR*0.35))/SR
bump=np.sin(2*np.pi*(95-40*t)*t)*np.exp(-t*16)+lp(rng.standard_normal(len(t)),0.25)*np.exp(-t*25)*0.6+np.sin(2*np.pi*620*t)*np.exp(-t*30)*0.2
save('bump',bump)
# pass: doppler whoosh (rising then falling filtered noise + engine buzz)
d=0.85; t=np.arange(int(SR*d))/SR
env=np.exp(-((t-0.38)/0.17)**2)
f=260*np.where(t<0.38,1.15,0.82)
buzz=np.sign(np.sin(2*np.pi*np.cumsum(f)/SR))*0.25
wh=np.zeros_like(t); s=0.0
n=rng.standard_normal(len(t))
a=0.05+0.25*env
for i in range(len(t)): s+=a[i]*(n[i]-s); wh[i]=s
save('pass',(wh*2.2+lp(buzz,0.2))*env)
print('ok')
