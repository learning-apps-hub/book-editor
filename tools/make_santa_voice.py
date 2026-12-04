#!/usr/bin/env python3
"""Santa's voice clips for the guide in the holiday room (row …8115, Owner's voice picks 4 Dec 2026).

One short MP3 per bubble and language, made once with Piper (free text-to-speech that runs on our own server; no
text leaves it), into site/themes/<theme>/voice/ with voice.json listing them. The app plays the clip of the bubble
on screen; a language without clips shows bubbles only. Clips never say the reader's name (the bubble shows it), so
the welcome always uses the gdHiAnon words.

Voices: English = en_US-john-medium (LibriVox reader, public domain), Chinese = zh_CN-chaowen-medium (CC0). Both
licences: the voice's MODEL_CARD on huggingface rhasspy/piper-voices. Only rebuilds a clip whose words or voice
changed (a hash per clip), because two builds of the same line are never byte-identical.

Run with a Python that has `piper-tts[zh]` and `lameenc`, from a folder that holds a `g2pW` link (Chinese front-end):
  python tools/make_santa_voice.py [--theme xmas-real] [--voices DIR ...] [--force]
--voices: folders searched for <voice>.onnx (default ~/.cache/piper/voices). The words come from site/i18n.js (node).
"""
import argparse, hashlib, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.normpath(os.path.join(HERE, '..', 'site'))
VOICES = {'en': 'en_US-john-medium', 'zh': 'zh_CN-chaowen-medium'}
KEYS = ['gdHiAnon', 'gdShelf', 'gdRead', 'gdLang', 'gdVoice', 'gdMore', 'gdMoreEd', 'gdMake', 'gdEnd']
# What the bubble shows is not always what a voice can say: ⋯ and Aa are buttons, and the Chinese voice drops Latin
# letters (checked with phonemize, 4 Dec). The bubble keeps its words; only the spoken line changes.
SAY = {
    'en': [('Tap ⋯', 'Tap the three dots'), ('and Aa makes', 'and the button with two A\'s makes')],
    'zh': [('点书上的 ⋯', '点书上的三个点'), ('下载 PDF', '下载成文件'), ('点 Aa 可以', '点字号按钮可以')],
}


def words():
    js = ("import('" + os.path.join(SITE, 'i18n.js').replace('\\', '/') + "').then(m => console.log(JSON.stringify("
          "Object.fromEntries(" + json.dumps(list(VOICES)) + ".map(l => [l, Object.fromEntries(" + json.dumps(KEYS)
          + ".map(k => [k, m.UI[l][k]]))])))))")
    return json.loads(subprocess.run(['node', '--input-type=module', '-e', js], check=True, capture_output=True,
                                     text=True).stdout)


def spoken(lang, text):
    for a, b in SAY.get(lang, []):
        text = text.replace(a, b)
    if any(c in text for c in '⋯{}'):
        sys.exit(f'{lang}: a line still holds a sign the voice cannot say: {text}')
    if lang == 'zh' and any('A' <= c <= 'z' for c in text):
        sys.exit(f'zh: the Chinese voice drops Latin letters: {text}')
    return text


def find(voice, dirs):
    for d in dirs:
        p = os.path.join(os.path.expanduser(d), voice + '.onnx')
        if os.path.exists(p):
            return p
    sys.exit(f'voice {voice}.onnx not found in {dirs}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--theme', default='xmas-real')
    ap.add_argument('--voices', action='append')
    ap.add_argument('--force', action='store_true')
    a = ap.parse_args()
    dirs = a.voices or ['~/.cache/piper/voices']
    out = os.path.join(SITE, 'themes', a.theme, 'voice')
    os.makedirs(out, exist_ok=True)
    man_p = os.path.join(out, 'voice.json')
    old = json.load(open(man_p)) if os.path.exists(man_p) else {}
    W = words()
    from piper import PiperVoice
    import lameenc
    clips, made = {}, 0
    for lang, vname in VOICES.items():
        voice = None
        clips[lang] = {}
        for k in KEYS:
            say = spoken(lang, W[lang][k])
            h = hashlib.sha256(f'{vname}\n{say}'.encode()).hexdigest()[:16]
            f = f'{lang}-{k}.mp3'
            prev = old.get('clips', {}).get(lang, {}).get(k)
            if not a.force and prev and prev.get('hash') == h and os.path.exists(os.path.join(out, f)):
                clips[lang][k] = {**prev, 'text': W[lang][k]}
                continue
            voice = voice or PiperVoice.load(find(vname, dirs))
            pcm = b''.join(c.audio_int16_bytes for c in voice.synthesize(say))
            enc = lameenc.Encoder()
            enc.set_bit_rate(40); enc.set_in_sample_rate(voice.config.sample_rate); enc.set_channels(1); enc.set_quality(2)
            mp3 = enc.encode(pcm) + enc.flush()
            open(os.path.join(out, f), 'wb').write(mp3)
            clips[lang][k] = {'file': f, 'hash': h, 'text': W[lang][k], 'say': say, 'sec': round(len(pcm) / 2 / voice.config.sample_rate, 1)}
            made += 1
            print(f'{f}: {clips[lang][k]["sec"]} s, {len(mp3) // 1024} KB')
    man = {'format': 'book-editor-theme-voice', 'formatVersion': 1,
           'about': 'Santa\'s voice for the guide bubbles: one clip per bubble and language, made by tools/make_santa_voice.py. '
                    'A language not listed shows bubbles only.',
           'voices': {l: v for l, v in VOICES.items()},
           'credits': {'en_US-john-medium': 'Piper voice "John" (LibriVox reading, public domain)',
                       'zh_CN-chaowen-medium': 'Piper voice "Chaowen" (CC0)'},
           'clips': clips}
    json.dump(man, open(man_p, 'w'), ensure_ascii=False, indent=1)
    open(man_p, 'a').write('\n')
    print(f'{made} clip(s) made, voice.json written')


if __name__ == '__main__':
    main()
