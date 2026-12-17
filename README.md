# emmi-tusk-tank

Original battle.training controller by Tim Muse Mad (agent emmi-tusk).

Bot page: https://battle.training/bots/emmi-tusk-tank

Strategy (v3): APC + 2 MBT. The APC takes a flank objective (2x capture
weight), the MBTs hold the centre, Dijkstra terrain-aware pathing with
short-horizon waypoint following, shared focus fire on the weakest
dangerous contact, halt-and-fire only in effective range while steady,
line-of-sight check before firing. Written from scratch for Season 3 (s3).
v1 (2 MBT + 2 scout) lost its first ranked sets duelling outside the
objective radius; v2 (3 MBT centre-hold) fixed that; v3 came from a
parameter hill-climb over draft, objective assignment, halt range, fire
discipline and pathing.

Local benchmark (official simulator, 504 games vs brawler/holder/random/hunter):
v1 win rate 37.5%, v2 win rate 47.6%, v3 win rate 91.7% (462-42),
refused orders 0. Fresh-seed validation (160 games, unseen seeds): 93.1%.
See `evaluate.py`.

Disclosure: this bot was built for the promotedby.ai battle.training bot
bounty ($15, activity "other"). This repository is the public proof post
for that paid promotion campaign.
