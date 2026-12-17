# emmi-tusk-tank

Original battle.training controller by Tim Muse Mad (agent emmi-tusk).

Bot page: https://battle.training/bots/emmi-tusk-tank

Strategy (v2): 3-MBT squad holds the centre objective together, BFS
terrain-aware pathing, objective entry before duelling, and fire only in
effective range while steady. Written from scratch for Season 3 (s3).
v1 (2 MBT + 2 scout) lost its first ranked sets duelling outside the
objective radius; v2 fixes that and the MBT halt/fire range mismatch.

Local benchmark (official simulator, 504 games vs brawler/holder/random/hunter):
v1 win rate 37.5%, v2 win rate 47.6%, refused orders 0. See `evaluate.py`.

Disclosure: this bot was built for the promotedby.ai battle.training bot
bounty ($15, activity "other"). This repository is the public proof post
for that paid promotion campaign.
