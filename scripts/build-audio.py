# Génère audio/*.mp3 à partir de content/contenu.json, avec les voix libres Piper siwis (femme) et upmc-pierre (homme).
# pip install piper-tts ; voix : releases « tts-models » de k2-fsa/sherpa-onnx, dossier passé en argument.
# Seuls les textes nouveaux ou modifiés sont générés (audio/index.json garde la trace des textes).
import difflib, json, os, re, subprocess, sys, unicodedata, numpy as np
from piper_tts import PiperVoice, SynthesisConfig
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); out = root + "/audio"; os.makedirs(out, exist_ok=True)
C = json.load(open(root + "/content/contenu.json")); V = sys.argv[1]
def load(n):
    d = f"{V}/{n}"; return PiperVoice.load(next(f"{d}/{f}" for f in os.listdir(d) if f.endswith(".onnx")))
F, M = (load("siwis-medium"), None), (load("upmc-medium"), 1)
WOMEN = {"La voisine", "Madame Ruiz", "Lucía", "Léa", "La cliente", "Ana"}
# Corrections de prononciation : liaisons fautives et voyelles ouvertes que le moteur se trompe à lire.
FIX = [(r"(aʁl)t(?= )", r"\1"), (r"(abˈ?it)t(?= )", r"\1"), (r"(ˈ?ɛt)z(?= )", r"\1"), (r"(mˈ?ɑ̃d)z(?= )", r"\1"), (r"(vˈ?aj)z(?= )", r"\1"), (r"(ʒuʁnˈ?o)z(?= )", r"\1"), (r"(fotˈ?o)z(?= )", r"\1"), (r"ʒ(ˈ?)øn", r"ʒ\1œn")]
# Le moteur varie à chaque prise : avec un dossier de reconnaissance vocale (sherpa-onnx whisper-base) en 2e argument,
# on enregistre jusqu'à 12 prises et on garde celle qui est la mieux comprise.
norm = lambda s: re.sub(r"[^a-z0-9]+", "", unicodedata.normalize("NFD", s.lower().replace("œ", "oe").replace("trente", "30").replace("vingt", "20")).encode("ascii", "ignore").decode())
hear = None
if len(sys.argv) > 2:
    import sherpa_onnx as so
    g = lambda q: next(sys.argv[2] + "/" + f for f in sorted(os.listdir(sys.argv[2])) if f.endswith(q))
    R = so.OfflineRecognizer.from_whisper(encoder=g("encoder.int8.onnx"), decoder=g("decoder.int8.onnx"), tokens=g("tokens.txt"), language="fr", task="transcribe", num_threads=2)
    def hear(x):
        n = int(len(x) * 16000 / SR); x = np.interp(np.arange(n) * SR / 16000, np.arange(len(x)), x).astype("f4")
        st = R.create_stream(); st.accept_waveform(16000, np.concatenate([np.zeros(4800, "f4"), x, np.zeros(8000, "f4")])); R.decode_stream(st); return norm(st.result.text)
low = []
def best(k, who, t):
    top = (-1, None); say = t if re.search(r"[.!?]$", t) else t + "."
    for i in range(12 if hear else 1):
        tts, sid = (F if i % 3 < 2 else (M[0], 0)) if who == "F" else M
        x = synth(tts, say, SynthesisConfig(speaker_id=sid, length_scale=(1.2, 1.35, 1.25)[i % 3], noise_scale=(.333, .5, .4)[i % 3], noise_w_scale=.4))
        r = difflib.SequenceMatcher(None, norm(t), hear(x)).ratio() if hear else 1
        if r > top[0]: top = (r, x)
        if r >= .9: break
    if top[0] < .75: low.append((round(top[0], 2), k, t))
    return top[1]
def synth(tts, t, cfg):
    out = []
    for ph in tts.phonemize(t):
        x = "".join(ph)
        for a, b in FIX: x = re.sub(a, b, x)
        r = tts.phoneme_ids_to_audio(tts.phonemes_to_ids(list(x)), cfg)
        r = r[0] if isinstance(r, tuple) else r
        out += [np.asarray(r, "f4").ravel(), np.zeros(int(SR * .3), "f4")]
    return np.concatenate(out[:-1])
def full(e): return e["q"].replace("___", e["a"][0]).replace("' ", "'") if "___" in e.get("q", "") else e["a"][0]
jobs = {}
for i, w in C["words"].items(): jobs[i] = [("F", w[0])]
for i, e in C["ex"].items():
    if not e.get("listen"): jobs[i] = [("F", re.sub(r"^[^:]*\S : ", "", full(e)))]
for i, l in C["lessons"].items():
    jobs[i + "-d"] = [("F" if who in WOMEN else "M", t) for who, t in l["d"]]
    jobs[i + "-m"] = [("F", l["wr"][2])]
SR = 22050
ip = out + "/index.json"; old = json.load(open(ip)) if os.path.exists(ip) else {}
n = 0
for k, parts in jobs.items():
    if old.get(k) == parts or old.get(k) == [list(p) for p in parts]: continue
    s = [np.zeros(int(SR * .12), "f4")]
    for who, t in parts:
        x = best(k, who, t)
        assert len(x) > SR * .15, (k, t)
        s += [x / max(1e-3, np.abs(x).max()) * .85, np.zeros(int(SR * .55), "f4")]
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-codec:a", "libmp3lame", "-b:a", "48k", f"{out}/{k}.mp3"], input=np.concatenate(s).tobytes(), check=True); n += 1
for f in os.listdir(out):
    if f.endswith(".mp3") and f[:-4] not in jobs: os.remove(f"{out}/{f}")
json.dump(jobs, open(ip, "w"), ensure_ascii=False, indent=0); print(n, "fichiers générés,", len(jobs), "au total")
for x in sorted(low): print("à réécouter :", *x)
