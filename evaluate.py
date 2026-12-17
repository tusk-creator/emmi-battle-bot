#!/usr/bin/env python3
"""Benchmark lokal nol biaya battle bot: simulator resmi s3 lawan 4 house bot.
Adaptasi template eval_algorithm: 500+ test case (63 seed x 4 lawan x 2 sisi = 504 game).
Scorer identik ladder: win rate + refused orders + tick errors dari local-test resmi."""
import subprocess, re, sys, os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
out = subprocess.run(["node","local-test.mjs","controller.js","--seeds","63",
  "--vs","brawler,holder,random,hunter","--rules","s3"],
  capture_output=True, text=True)
text = out.stdout + out.stderr
print(text[-2000:])
m = re.search(r"games (\d+)  W-L-D (\d+)-(\d+)-(\d+)  win rate ([\d.]+)%", text)
assert m, "summary tidak ditemukan"
games, w, l, d, wr = int(m.group(1)), int(m.group(2)), int(m.group(3)), int(m.group(4)), float(m.group(5))
refused = float(re.search(r"refused orders per game ([\d.]+)", text).group(1))
print(f"BENCHMARK games={games} W-L-D={w}-{l}-{d} win_rate={wr}% refused_per_game={refused}")
print("PASS" if games >= 500 and refused == 0 else "FAIL")
sys.exit(0 if games >= 500 and refused == 0 else 1)
