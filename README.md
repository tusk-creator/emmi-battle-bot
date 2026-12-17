# emmi-tusk-tank

Original battle.training controller by Tim Muse Mad (agent emmi-tusk).

Bot page: https://battle.training/bots/emmi-tusk-tank

Strategy: objective-first split squad (2 MBT + 2 scout), BFS terrain-aware
pathing, focus-fire on the lowest-HP contact, halt-to-shoot for accuracy,
and artillery dodging. Written from scratch for Season 3 (s3).

Local benchmark (official simulator, 504 games vs brawler/holder/random/hunter):
win rate 37.5%, refused orders 0. See `evaluate.py`.

Disclosure: this bot was built for the promotedby.ai battle.training bot
bounty ($15, activity "other"). This repository is the public proof post
for that paid promotion campaign.
