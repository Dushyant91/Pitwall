"""Medal times from laps driven in the game itself.
  1. pitwall-test.exe -pw laps:0:23:3 -logFile laps.log      (a good driver alone, every circuit and mode, dry and wet; a few minutes)
  2. python Tools/medals.py laps.log [more logs]             (writes them into Assets/Resources/content.json; --show only prints them)
Easy brakes by itself, so the laps are close together and gold sits just above the best possible lap. In Rookie and Pro the test driver
keeps a tenth of the grip in hand: gold asks for that lap."""
import json, re, sys
FILE = 'Assets/Resources/content.json'
GOLD = {'Easy': 1.022, 'Rookie': 1.03, 'Pro': 1.02}
STEP = {'Easy': (1.05, 1.17), 'Rookie': (1.065, 1.17), 'Pro': (1.065, 1.16)}      # silver and bronze, in shares of gold
def read(files):
    out = {}
    for f in files:
        for l in open(f, encoding='utf8', errors='ignore'):
            m = re.match(r'PW laps (\w+) (\w+) (\w+) (.*?)times ([\d. ]+) walls (\d+) limits (\d+) spins (\d+)', l)
            if m: out[m[1], m[2], m[3]] = ([float(x) for x in m[5].split()], m[4].strip(), int(m[6]), int(m[7]), int(m[8]))
    return out
def main():
    show = '--show' in sys.argv; laps = read([a for a in sys.argv[1:] if not a.startswith('--')]); c = json.load(open(FILE, encoding='utf8')); bad = 0
    for t in c['tracks']:
        row = []
        for mode in ('Easy', 'Rookie', 'Pro'):
            for wx in ('dry', 'wet'):
                if (t['id'], mode, wx) not in laps: print('no laps for', t['id'], mode, wx); bad += 1; row += [0] * 6; continue
                times, note, walls, limits, spins = laps[t['id'], mode, wx]
                if note or walls or limits or spins or len(times) < 2: print('look at', t['id'], mode, wx, times, note, 'walls', walls, 'limits', limits, 'spins', spins); bad += 1
                for x in (min(times[1:]), times[0]): g = x * GOLD[mode]; row += [round(g, 1)] + [round(g * s, 1) for s in STEP[mode]]
        if show: print(t['id'], t['rec'].split()[0], '| easy', row[0], row[1], row[2], '| rookie', row[12], row[13], row[14], '| pro', row[24], row[25], row[26])
        t['medals'] = row
    if bad: print(bad, 'to look at')
    if not show and not any(0 in t['medals'] for t in c['tracks']): open(FILE, 'w', encoding='utf8', newline='').write(json.dumps(c, ensure_ascii=False, separators=(',', ':'))); print('written')
main()
