#!/usr/bin/env python3
"""Writes shared/resources/biomes.json "list" from the table below (keeps the other keys of the file).
python3 tools/dev/biomes.py   then   node tools/tests/worldgen.test.mjs  (every biome must turn up somewhere).

A row: name, label, land classes, temperature bands, humidity bands, look. Bands:
  temperature (falls with height) F freezing < .18 < C cold < .36 < T temperate < .58 < W warm < .76 < H hot
  humidity                        A arid < .2 < D dry < .4 < M middling < .6 < We wet < .8 < V very wet
Land classes (Terrain.js classOf): deepsea sea river lake crater beach cliffcoast island wetland lowland hills highland plateau
steep mountain peak volcano ashland dome. The biomes of a class that fit a place share it along a slow variant noise,
by weight; rare = a small weight."""
import json, os

T_BANDS = {'F': (-1.0, .18), 'C': (.18, .36), 'T': (.36, .58), 'W': (.58, .76), 'H': (.76, 1.2)}
M_BANDS = {'A': (-.1, .2), 'D': (.2, .4), 'M': (.4, .6), 'We': (.6, .8), 'V': (.8, 1.1)}
TEMP = {'F': (-22, -30), 'C': (3, -7), 'T': (17, 8), 'W': (25, 16), 'H': (36, 18)}
ORDER_T, ORDER_M = list(T_BANDS), list(M_BANDS)

# Grass and leaf colours (Minecraft style: one grass block, tinted). By climate unless a biome names its own (grass=, leaves=).
# The terrain shader blends them over some tens of blocks (client/render/terrain/TintView.js).
GRASS = {'F': ['#86b39a', '#83b496', '#80b497', '#7cb197', '#78ae96'],
         'C': ['#9aae74', '#8db67c', '#7fb87e', '#6fb07a', '#62a874'],
         'T': ['#a9b25b', '#93bc58', '#79c05a', '#62b44b', '#52a940'],
         'W': ['#bdb655', '#a9bf55', '#8fc14f', '#6dc045', '#58c23d'],
         'H': ['#c9b45a', '#bfb755', '#9fc04a', '#6ac53e', '#59c93c']}
def mid(spec, order):
    if spec in (None, '*'): return order[len(order) // 2]
    a, b = (spec.split('-') + [spec])[:2] if '-' in spec else (spec, spec)
    return order[(order.index(a) + order.index(b)) // 2]
def hexrgb(h): return [int(h[i:i + 2], 16) for i in (1, 3, 5)]
def leaves_of(g):   # leaves: a little darker and greener than the grass
    r, gg, b = hexrgb(g); return '#%02x%02x%02x' % (int(r * .72), int(gg * .86), int(b * .62))

def span(bands, spec, order):
    if spec in (None, '*'): return None
    a, b = (spec.split('-') + [spec])[:2] if '-' in spec else (spec, spec)
    lo, hi = bands[a][0], bands[b][1]
    return [round(lo, 2), round(hi, 2)]

rows = []
def B(name, label, cls, t, m, weight=1.0, **look):
    rows.append((name, label, cls.split(), t, m, weight, look))

# ----------------------------------------------------------------------------------------------------------------- water
B('ocean', 'Ocean', 'sea', 'T-W', '*', 2, top='sand', soil='sand', bed='sand', plants=[('seagrass', .1), ('kelp', .04)])
B('warm_ocean', 'Warm Ocean', 'sea', 'H', '*', 2, top='sand', soil='sand', bed='sand', trees=[('coral', 2), ('coral_brain', 1), ('tube_coral', 1), ('coral_table', 1)], density=.12, wet=True,
  plants=[('coral_fan', .06), ('seagrass', .08)], sky='tropic')
B('cold_ocean', 'Cold Ocean', 'sea', 'C', '*', 2, top='gravel', soil='gravel', bed='gravel', plants=[('kelp', .06)])
B('frozen_ocean', 'Frozen Ocean', 'sea deepsea', 'F', '*', 2, top='gravel', soil='gravel', bed='gravel', snow=True, trees=[('iceberg', 1)], density=.03, wet=True, sky='frost', ambient='snow', weather='snow')
B('deep_ocean', 'Deep Ocean Trench', 'deepsea', 'C-H', '*', 2, top='gravel', soil='stone', bed='gravel', plants=[('kelp', .03)])
B('river', 'River', 'river', 'T-W', 'D-We', 2, top='sand', soil='clay', bed='sand', plants=[('seagrass', .06), ('reeds', .02)])
B('cold_river', 'Cold River', 'river', 'F-C', '*', 2, top='gravel', soil='gravel', bed='gravel', snow=None)
B('muddy_river', 'Muddy River', 'river', 'T-W', 'V', 1.2, top='mud', soil='mud', bed='mud', plants=[('cattail', .05), ('seagrass', .04)])
B('tropical_river', 'Tropical River', 'river', 'H', 'M-V', 2, top='sand', soil='sand', bed='sand', plants=[('seagrass', .14), ('kelp', .04)], sky='tropic')
B('desert_river', 'Desert River', 'river', 'W-H', 'A-D', 2, top='sand', soil='sandstone', bed='sand', trees=[('palm', 1)], density=.08, plants=[('reeds', .08)], sky='desert')
B('lake', 'Lake', 'lake', 'C-W', 'D-V', 3, top='clay', soil='clay', bed='sand', plants=[('seagrass', .1), ('reeds', .03)])
B('salt_lake', 'Salt Lake', 'lake', 'W-H', 'A-D', 2, top='salt', soil='salt', bed='salt', trees=[('salt_pillar', 1)], density=.04, wet=True, sky='desert', dry=True)

# ---------------------------------------------------------------------------------------------------------------- coasts
B('beach', 'Sandy Beach', 'beach', 'T-W', 'D-We', 3, top='sand', soil='sand', body='sandstone', plants=[('dry_grass', .03)])
B('gravel_beach', 'Gravel Beach', 'beach', 'C', '*', 2, top='gravel', soil='gravel', plants=[('dry_grass', .02)])
B('dune_beach', 'Dune Beach', 'beach', 'T-W', 'M-V', 1.4, top='sand', soil='sand', plants=[('dry_grass', .3), ('tall_grass', .06)])
B('snowy_beach', 'Snowy Beach', 'beach cliffcoast', 'F', '*', 2, top='snow', soil='gravel', snow=True, sky='frost', ambient='snow', weather='snow')
B('stony_shore', 'Stony Shore', 'cliffcoast beach', 'C-T', '*', 1.2, top='stone', soil='stone', cliff='stone', plants=[('moss', .0)])
B('black_sand_beach', 'Black Sand Beach', 'beach', 'C-W', 'M-V', .8, top='black_sand', soil='black_sand', body='basalt', trees=[('basalt_columns', 1)], density=.02)
B('tropical_shore', 'Tropical Shore', 'beach', 'H', 'M-V', 2, top='pink_sand', soil='sand', trees=[('palm', 1)], density=.12, plants=[('dry_grass', .05)], sky='tropic')
B('white_cliffs', 'White Cliffs', 'cliffcoast', 'T-W', '*', 1.5, top='grass', soil='chalk', body='chalk', cliff='chalk', plants=[('tall_grass', .2), ('poppy', .01)])
B('basalt_cliffs', 'Basalt Cliffs', 'cliffcoast', 'C-T', 'M-V', 1, top='grass', soil='basalt', body='basalt', cliff='basalt', trees=[('basalt_columns', 1)], density=.03, plants=[('tall_grass', .12)])
B('granite_cliffs', 'Granite Cliffs', 'cliffcoast steep', 'C-W', 'D-M', .6, top='grass', soil='granite', body='granite', cliff='granite', trees=[('pine', 1)], density=.05, plants=[('tall_grass', .12)])
B('mangrove_coast', 'Mangrove Coast', 'beach', 'H', 'We-V', 1.5, top='mud', soil='mud', trees=[('mangrove', 1)], density=.35, wet=True, plants=[('reeds', .05)], sky='swamp', ambient='fireflies', leaves='#8db127')
B('tropical_islands', 'Tropical Islands', 'island', 'H', 'M-V', 2, top='sand', soil='sand', trees=[('palm', 3), ('jungle', 1)], density=.14, plants=[('fern', .06), ('dry_grass', .05)], sky='tropic')
B('mediterranean_island', 'Mediterranean Island', 'island', 'W-H', 'A-D', 2, top='grass', soil='dirt', cliff='limestone', trees=[('olive', 3), ('cypress', 2)], density=.1, plants=[('dry_grass', .2), ('lavender', .02)], sky='savanna', grass='#a8b05c', leaves='#8a9a4a')
B('cold_island', 'Cold Island', 'island', 'F-C', '*', 2, top='grass', soil='dirt', cliff='stone', trees=[('spruce', 1)], density=.05, plants=[('tall_grass', .1)], sky='frost')

# ------------------------------------------------------------------------------------------------------ temperate forest
G_FOREST = [('tall_grass', .2), ('fern', .04)]
B('oak_forest', 'Oak Forest', 'lowland hills island', 'T', 'M', 2, top='grass', trees=[('oak', 5), ('oak_grand', .3), ('birch', 1)], density=.45, plants=G_FOREST + [('poppy', .008), ('dandelion', .008)], ambient='leaves')
B('birch_forest', 'Birch Forest', 'lowland hills', 'T', 'M', 1.2, top='grass', trees=[('birch', 1)], density=.42, plants=G_FOREST + [('cornflower', .01)], ambient='leaves')
B('silver_birch_forest', 'Silver Birch Forest', 'lowland hills', 'C-T', 'M-We', .8, top='grass', trees=[('birch', 3), ('aspen', 1)], density=.38, plants=[('tall_grass', .2), ('dandelion', .02)], ambient='autumn', sky='autumn', grass='#a4b85a')
B('beech_forest', 'Old Beech Forest', 'lowland hills', 'T', 'We', 1, top='podzol', trees=[('beech', 3), ('beech_gold', 2), ('oak_grand', .4)], density=.4, plants=[('fern', .08), ('brown_mushroom', .01)], ambient='autumn', sky='autumn')
B('dark_forest', 'Dark Forest', 'lowland hills', 'T', 'We-V', 1.2, top='grass', trees=[('darkoak', 4), ('darkoak_grand', .4)], density=.7, plants=[('fern', .1), ('red_mushroom', .01), ('brown_mushroom', .01)], sky='gloomwood', grass='#507a32', leaves='#466b2c')
B('temperate_rainforest', 'Temperate Rainforest', 'hills lowland', 'C-T', 'V', 1.2, top='moss', soil='dirt', trees=[('redwood', 1), ('old_spruce', 2), ('fir', 1)], density=.55, plants=[('fern', .25), ('giant_fern', .02)], ambient='drips', always='rain', grass='#4f9a52', leaves='#3d8a45')
B('mossy_oak_wood', "Mossy Oak Wood", 'hills', 'C-T', 'We-V', .8, top='moss', soil='dirt', trees=[('oak', 2), ('boulder_moss', 2)], density=.4, plants=[('fern', .2)], sky='gloomwood', grass='#5e9a50', leaves='#4d8840')
B('maple_forest', 'Maple Forest', 'hills lowland', 'T', 'M-We', 1.2, top='grass', trees=[('maple', 4), ('maple_grand', .3)], density=.42, plants=[('tall_grass', .15), ('fern', .04)], ambient='autumn', sky='autumn')
B('autumn_forest', 'Autumn Forest', 'lowland hills', 'C-T', 'M', 1, top='grass', trees=[('maple', 2), ('beech', 1), ('birch', 1)], density=.4, plants=[('dry_grass', .1), ('fern', .04)], ambient='autumn', sky='autumn', grass='#b5a24a', leaves='#c08a30')
B('aspen_forest', 'Aspen Forest', 'hills', 'C', 'M-We', 1, top='grass', trees=[('aspen', 1)], density=.45, plants=[('fern', .12), ('dandelion', .01)], ambient='autumn', sky='autumn', grass='#a9b15a', leaves='#b8a03a')
B('cherry_grove', 'Cherry Blossom Grove', 'hills', 'T', 'M-We', 1, top='grass', trees=[('cherry', 4), ('cherry_grand', .4)], density=.3, plants=[('tall_grass', .2), ('tulip', .01)], ambient='petals', sky='blossom', grass='#8ccb6a')
B('sugi_forest', 'Sugi Forest', 'hills', 'T-W', 'We-V', 1, top='grass', trees=[('sugi', 4), ('boulder_moss', .6)], density=.5, plants=[('fern', .2)], ambient='leaves')
B('wisteria_forest', 'Wisteria Forest', 'lowland', 'T-W', 'We', .8, top='grass', trees=[('wisteria', 1)], density=.35, plants=[('tall_grass', .2), ('cornflower', .01)], ambient='petals', sky='blossom', grass='#86c46c')
B('willow_forest', 'Willow Forest', 'lowland', 'T', 'We-V', .8, top='grass', soil='mud', trees=[('willow', 3), ('willow_grand', .4)], density=.35, plants=[('reeds', .05), ('tall_grass', .2)])
B('magnolia_woodland', 'Magnolia Woodland', 'lowland', 'T-W', 'M', .7, top='grass', trees=[('magnolia', 3), ('oak', 1)], density=.3, plants=[('tall_grass', .2), ('daisy', .01)], ambient='petals', sky='blossom', grass='#8cc66e')
B('orchard', 'Orchard', 'lowland', 'T', 'M', .6, top='grass', trees=[('oak', 1)], density=.28, plants=[('tall_grass', .25), ('dandelion', .02)], ambient='pollen')
B('forest_clearings', 'Forest with Clearings', 'lowland hills island', 'T', 'M-We', 1, top='grass', trees=[('oak', 3), ('birch', 1), ('oak_fallen', .5)], density=.22, plants=[('tall_grass', .3), ('poppy', .015), ('daisy', .015)], ambient='pollen')

# ---------------------------------------------------------------------------------------------------- conifer and boreal
B('taiga', 'Taiga', 'lowland hills island', 'C', 'M-We', 2, top='grass', trees=[('spruce', 1)], density=.45, plants=[('fern', .15), ('tall_grass', .1)])
B('old_growth_taiga', 'Old Growth Taiga', 'lowland hills', 'C', 'We-V', 1.2, top='podzol', trees=[('old_spruce', 3), ('spruce', 1), ('boulder_moss', .4)], density=.5, plants=[('fern', .25), ('brown_mushroom', .01)], grass='#6a9e68')
B('redwood_forest', 'Redwood Forest', 'hills', 'T', 'We-V', 1, top='podzol', trees=[('redwood', 1), ('boulder_moss', .3)], density=.4, plants=[('fern', .3)], c=[.45, .62], grass='#5b9a4f')
B('fir_forest', 'Fir Forest', 'hills highland', 'C', 'M-We', 1.2, top='grass', trees=[('fir', 1)], density=.5, plants=[('fern', .12)])
B('pine_forest', 'Pine Forest', 'lowland hills', 'C-T', 'D-M', 1.4, top='podzol', trees=[('pine', 1)], density=.38, plants=[('dry_grass', .08), ('fern', .04)])
B('larch_taiga', 'Larch Taiga', 'lowland hills', 'C', 'D-M', 1, top='grass', trees=[('larch', 1)], density=.4, plants=[('dry_grass', .08), ('tall_grass', .08)], ambient='autumn', sky='autumn', grass='#a2a865')
B('siberian_taiga', 'Siberian Taiga', 'lowland', 'F', 'D-M', 1.2, top='snow', trees=[('spruce', 1)], density=.16, snow=True, plants=[], sky='frost', ambient='snow', weather='snow')
B('snowy_taiga', 'Snowy Taiga', 'lowland hills', 'F', 'M-V', 1.6, top='snow', trees=[('spruce', 2), ('fir', 1)], density=.45, snow=True, sky='frost', ambient='snow', weather='snow')
B('birch_taiga', 'Birch Taiga', 'lowland hills', 'C', 'M', 1, top='grass', trees=[('birch', 1), ('spruce', 1)], density=.4, plants=[('fern', .1), ('tall_grass', .1)])
B('snowy_maple_forest', 'Snowy Maple Forest', 'hills', 'F', 'M-We', .7, top='snow', trees=[('maple', 1)], density=.35, snow=True, sky='frost', ambient='snow', weather='snow')
B('snowy_cherry_grove', 'Snowy Cherry Grove', 'hills', 'F', 'D-M', .5, top='snow', trees=[('cherry', 1)], density=.3, snow=True, sky='frost', ambient='petals', weather='snow', grass='#8fb89a')
B('alpine_grove', 'Alpine Grove', 'highland mountain', 'C', 'M-V', 1.5, top='grass', trees=[('spruce', 2), ('fir', 1), ('boulder_moss', .4)], density=.35, plants=[('fern', .1), ('tall_grass', .1)])
B('pine_slopes', 'Pine Slopes', 'mountain highland', 'C-T', 'D-M', 1.2, top='grass', cliff='stone', trees=[('pine', 1)], density=.3, plants=[('dry_grass', .08)])

# ------------------------------------------------------------------------------------------------------------- grassland
B('plains', 'Plains', 'lowland island', 'T', 'D-M', 2.4, top='grass', trees=[('oak', 1)], density=.02, plants=[('tall_grass', .45), ('dandelion', .006), ('poppy', .006)], open=True)
B('meadow', 'Meadow', 'highland plateau', 'C-T', 'M-We', 1.5, top='grass', trees=[('birch', 1)], density=.02, plants=[('tall_grass', .5), ('cornflower', .02), ('daisy', .02)], ambient='pollen', open=True, grass='#83bb6d')
B('flower_fields', 'Flower Fields', 'lowland hills', 'T', 'M-We', 1, top='grass', density=0, plants=[('tall_grass', .3), ('poppy', .03), ('dandelion', .03), ('cornflower', .03), ('tulip', .03), ('daisy', .03)], ambient='pollen', open=True, grass='#72c25a')
B('blooming_plateau', 'Blooming Plateau', 'plateau', 'T-W', 'M-We', 1.2, top='grass', density=0, plants=[('tall_grass', .3), ('tulip', .03), ('daisy', .03), ('sunflower', .01)], ambient='pollen', open=True, grass='#7ec05a')
B('prairie', 'Prairie', 'lowland', 'W', 'D-M', 1.6, top='grass', trees=[('oak', 1)], density=.03, plants=[('tall_grass', .55), ('sunflower', .004)], open=True, sky='savanna', grass='#a8b85a')
B('steppe', 'Steppe', 'lowland hills', 'C-T', 'A-D', 2, top='grass', density=0, plants=[('dry_grass', .4)], open=True, sky='savanna', weather='sand', ambient='dust', grass='#b4b05a')
B('shrubland', 'Shrubland', 'lowland hills', 'T-W', 'D', 1.4, top='grass', trees=[('bush', 2), ('oak_sapling', 1)], density=.06, plants=[('dry_grass', .3)], open=True, grass='#aab55a')
B('chaparral', 'Chaparral', 'hills', 'W', 'A-D', 1.2, top='grass', cliff='stone', trees=[('bush', 2), ('olive', 1)], density=.07, plants=[('dry_grass', .3)], open=True, sky='savanna', grass='#b0ad5c', leaves='#94954a')
B('heath', 'Heath', 'hills highland', 'C', 'M-We', 1.4, top='grass', soil='peat', density=0, plants=[('heather', .35), ('tall_grass', .1)], open=True, sky='storm', grass='#8a9a5a')
B('poppy_fields', 'Poppy Fields', 'lowland', 'T', 'M', .6, top='grass', density=0, plants=[('poppy', .08), ('tall_grass', .2)], open=True, ambient='pollen')
B('lavender_fields', 'Lavender Fields', 'lowland hills', 'W', 'D-M', .8, top='grass', trees=[('cypress', 1)], density=.03, plants=[('lavender', .2), ('dry_grass', .1)], open=True, ambient='pollen', grass='#a5b35a', leaves='#8a9a4a')
B('cypress_fields', 'Cypress Fields', 'hills', 'W', 'D', 1, top='grass', cliff='limestone', trees=[('cypress', 3), ('olive', 1)], density=.07, plants=[('dry_grass', .2), ('poppy', .01)], open=True, sky='savanna', grass='#a8b05c', leaves='#8a9a4a')
B('barley_fields', 'Barley Fields', 'lowland', 'T', 'D-M', .8, top='grass', density=0, plants=[('wheat', .6)], open=True, ambient='pollen', grass='#b8b860')
B('highland_meadow', 'Highland Meadow', 'highland', 'T', 'M-V', 1.2, top='grass', trees=[('boulder', 1), ('boulder_moss', 1)], density=.03, plants=[('tall_grass', .4), ('cornflower', .02), ('daisy', .02)], open=True, ambient='pollen', grass='#7fbb68')
B('alpine_highlands', 'Alpine Highlands', 'highland mountain', 'F-C', 'D-M', 1.4, top='grass', cliff='stone', trees=[('boulder', 1)], density=.02, plants=[('tall_grass', .25)], open=True)
B('shield', 'Shield', 'lowland hills', 'C', 'D-M', 1, top='mossy_stone', soil='stone', trees=[('spruce', 1), ('boulder', .5)], density=.08, plants=[('fern', .05)], open=True)
B('tundra', 'Tundra', 'lowland hills', 'F', 'A-D', 2, top='grass', soil='dirt', trees=[('bush', 1)], density=.02, plants=[('dry_grass', .2), ('frost_flower', .01)], open=True, sky='frost', weather='snow', grass='#9aa87a')

# -------------------------------------------------------------------------------------------------------------- wetlands
B('swamp', 'Swamp', 'wetland', 'T', 'We-V', 2, top='grass', soil='mud', bed='mud', trees=[('willow', 3), ('oak', 1)], density=.3, wet=True, plants=[('reeds', .1), ('tall_grass', .2)], sky='swamp', ambient='fireflies', grass='#6a7039', leaves='#5e6a33')
B('bayou', 'Bayou', 'wetland', 'W', 'We-V', 2, top='grass', soil='mud', bed='mud', trees=[('bald_cypress', 3), ('willow', 1)], density=.35, wet=True, plants=[('reeds', .08), ('fern', .1)], sky='swamp', ambient='fireflies', grass='#6b7a3a', leaves='#5f7534')
B('marsh', 'Marsh', 'wetland', 'T-W', 'We', 1.5, top='grass', soil='mud', bed='mud', density=0, plants=[('reeds', .25), ('cattail', .15), ('tall_grass', .2)], open=True)
B('fen', 'Fen', 'wetland', 'C', 'We-V', 1.5, top='grass', soil='peat', bed='mud', trees=[('pine', 2), ('spruce_dead', 1)], density=.08, plants=[('cattail', .2), ('fern', .05)], grass='#7d8a55')
B('bog', 'Bog', 'wetland', 'F-C', 'M-V', 1.5, top='moss', soil='peat', bed='peat', trees=[('spruce', 1)], density=.05, plants=[('cattail', .08), ('strawberry', .01)], sky='storm', grass='#8a8f5c')
B('pantanal', 'Flooded Grassland', 'wetland', 'H', 'We', 1.5, top='grass', soil='mud', bed='mud', trees=[('savanna_acacia', 1)], density=.03, wet=True, plants=[('tall_grass', .4), ('reeds', .08)], open=True, sky='tropic', grass='#9fbd4c')
B('flooded_forest', 'Flooded Forest', 'wetland', 'H', 'V', 1.5, top='grass', soil='mud', bed='mud', trees=[('jungle', 2), ('kapok', 1)], density=.4, wet=True, plants=[('fern', .2)], sky='tropic', ambient='fireflies', grass='#4fb43a', leaves='#2fa222')
B('orchid_swamp', 'Orchid Swamp', 'wetland', 'W-H', 'We-V', 1, top='grass', soil='mud', bed='mud', trees=[('willow', 2), ('jungle_bush', 1)], density=.25, wet=True, plants=[('tulip', .04), ('rose', .03), ('reeds', .06)], sky='swamp', ambient='petals', grass='#5f8a3c')
B('ice_marsh', 'Ice Marsh', 'wetland', 'F', '*', 1.5, top='snow', soil='peat', bed='peat', snow=True, density=0, plants=[('reeds', .1)], sky='frost', ambient='snow', weather='snow')
B('bamboo_wetlands', 'Bamboo Wetlands', 'wetland', 'W', 'V', 1, top='grass', soil='mud', bed='mud', trees=[('bamboo', 1)], density=.4, wet=True, plants=[('reeds', .08)], sky='tropic', grass='#6bc04a')

# -------------------------------------------------------------------------------------------------------------- tropical
B('jungle', 'Jungle', 'lowland hills', 'H', 'V', 2.4, top='grass', trees=[('jungle', 4), ('jungle_bush', 2)], density=.75, plants=[('fern', .3), ('giant_fern', .03)], sky='tropic', ambient='fireflies', grass='#59c93c', leaves='#30bb0b')
B('rainforest', 'Rainforest', 'lowland hills', 'H', 'We-V', 1.6, top='grass', trees=[('kapok', 2), ('palm', 1), ('jungle_bush', 1)], density=.6, plants=[('fern', .3)], sky='tropic', always='rain', ambient='drips', grass='#4fbf3a', leaves='#2fae22')
B('sparse_rainforest', 'Sparse Rainforest', 'lowland hills', 'H', 'We', 1.2, top='grass', trees=[('kapok', 1), ('jungle', 1)], density=.22, plants=[('fern', .2), ('tall_grass', .2)], sky='tropic')
B('cloud_forest', 'Cloud Forest', 'mountain highland', 'W-H', 'We-V', 1.4, top='moss', trees=[('jungle', 2), ('tree_fern', 2), ('boulder_moss', 1)], density=.5, plants=[('fern', .35)], sky='storm', always='rain', ambient='drips', grass='#4fa863', leaves='#3b9850')
B('bamboo_forest', 'Bamboo Forest', 'hills', 'W-H', 'We-V', 1, top='grass', trees=[('bamboo', 1)], density=.7, plants=[('fern', .1)], sky='tropic', grass='#6bc94a')
B('dry_tropical_forest', 'Dry Tropical Forest', 'lowland hills', 'H', 'M', 1.4, top='grass', trees=[('acacia_dead', 1), ('jungle', 1), ('olive', 1)], density=.3, plants=[('dry_grass', .3)], sky='savanna', ambient='leaves', grass='#b0b258', leaves='#9a9a34')
B('eucalyptus_forest', 'Eucalyptus Forest', 'lowland hills', 'W-H', 'D-M', 1.4, top='grass', trees=[('eucalyptus', 1)], density=.4, plants=[('dry_grass', .2)], ambient='leaves', grass='#9cb85a')
B('tsingy_forest', 'Tsingy Forest', 'hills plateau', 'H', 'M-We', .8, top='grass', cliff='limestone', soil='limestone', trees=[('tsingy', 3), ('jungle_bush', 1)], density=.35, plants=[('fern', .1)], sky='tropic', grass='#62b848')
B('jungle_mountains', 'Jungle Mountains', 'mountain steep', 'W-H', 'We-V', 1.5, top='grass', cliff='mossy_stone', trees=[('jungle', 2), ('jungle_bush', 2)], density=.4, plants=[('fern', .2)], sky='tropic', grass='#52b83e', leaves='#30a20e')
B('tepui', 'Tepui', 'plateau', 'H', 'We-V', 1.2, top='grass', cliff='sandstone', trees=[('jungle_bush', 2), ('tree_fern', 1)], density=.2, plants=[('fern', .2)], sky='storm', always='rain', grass='#56b048')
B('karst_towers', 'Karst Towers', 'hills', 'W-H', 'We-V', .8, top='grass', cliff='limestone', trees=[('karst_tower', 1), ('bamboo', .5)], density=.08, plants=[('fern', .15), ('tall_grass', .2)], sky='tropic', grass='#5cba44')

# --------------------------------------------------------------------------------------------------- savanna and dry land
B('savanna', 'Savanna', 'lowland', 'H', 'D-M', 2.4, top='grass', trees=[('savanna_acacia', 1)], density=.04, plants=[('tall_grass', .4), ('dry_grass', .2)], open=True, sky='savanna', grass='#bfb755', leaves='#aea42a')
B('baobab_savanna', 'Baobab Savanna', 'lowland', 'H', 'D', 1, top='grass', trees=[('baobab', 1)], density=.03, plants=[('dry_grass', .4)], open=True, sky='savanna', grass='#c4b456', leaves='#aea42a')
B('jacaranda_savanna', 'Jacaranda Savanna', 'lowland hills', 'W-H', 'M', .8, top='grass', trees=[('jacaranda', 1)], density=.05, plants=[('tall_grass', .35)], open=True, sky='savanna', ambient='petals', grass='#b2b85a')
B('dry_bushland', 'Dry Bushland', 'lowland hills', 'H', 'A-D', 1.4, top='grass', soil='red_sand', trees=[('bush', 2), ('acacia_sapling', 1)], density=.08, plants=[('dry_grass', .3), ('dead_bush', .01)], open=True, sky='savanna', grass='#c2ad5a', leaves='#a89a3a')
B('savanna_slopes', 'Savanna Slopes', 'hills highland', 'H', 'D-M', 1.6, top='grass', cliff='terracotta_orange', trees=[('savanna_acacia', 1)], density=.05, plants=[('dry_grass', .3)], open=True, sky='savanna', grass='#bdb050', leaves='#aea42a')
B('outback', 'Outback', 'lowland hills', 'H', 'A', 1.4, top='red_sand', soil='red_sand', body='terracotta_orange', trees=[('bush', 2), ('acacia_sapling', 1)], density=.03, plants=[('dry_grass', .15)], open=True, dry=True, sky='desert', weather='sand', ambient='dust')
B('inselberg', 'Inselberg', 'dome', 'W-H', '*', 1, top='terracotta_red', soil='terracotta_red', body='terracotta_red', cliff='terracotta_red', density=0, dry=True, sky='desert', open=True)

# ---------------------------------------------------------------------------------------------------------------- desert
DESERT = dict(dry=True, sky='desert', weather='sand', ambient='dust', open=True)
B('desert', 'Desert', 'lowland', 'H', 'A', 2, top='sand', soil='sandstone', body='sandstone', trees=[('cactus', 2), ('big_cactus', 1)], density=.02, plants=[('dead_bush', .005)], **DESERT)
B('sand_dunes', 'Sand Dunes', 'lowland hills', 'H', 'A', 2, top='sand', soil='sand', body='sandstone', density=0, **DESERT)
B('saguaro_desert', 'Saguaro Desert', 'lowland hills', 'H', 'A-D', 1.2, top='sand', soil='sandstone', trees=[('big_cactus', 3), ('cactus_barrel', 1)], density=.05, plants=[('dead_bush', .01)], **DESERT)
B('joshua_desert', 'Joshua Tree Desert', 'highland hills', 'W-H', 'A-D', 1.2, top='sand', soil='sandstone', trees=[('joshua', 1)], density=.04, plants=[('dry_grass', .05)], **DESERT)
B('blooming_desert', 'Blooming Desert', 'lowland', 'H', 'D', 1, top='sand', soil='sandstone', trees=[('cactus', 1), ('cactus_garden', 1)], density=.05, plants=[('dry_grass', .1), ('poppy', .01), ('dandelion', .01)], dry=True, sky='desert', open=True)
B('gravel_desert', 'Gravel Desert', 'lowland hills', 'T-W', 'A', 1.4, top='gravel', soil='gravel', density=0, plants=[('dead_bush', .005)], **DESERT)
B('red_desert', 'Red Desert', 'lowland hills', 'H', 'A', 1.2, top='red_sand', soil='red_sand', body='terracotta_orange', trees=[('cactus', 1)], density=.01, **DESERT)
B('oasis', 'Oasis', 'lake wetland', 'H', 'A-D', 1, top='grass', soil='sand', bed='sand', trees=[('palm', 1)], density=.3, wet=True, plants=[('reeds', .1), ('tall_grass', .2)], sky='desert', dry=True, grass='#7cc04a')
B('guelta', 'Guelta', 'steep', 'H', 'A-D', 1, top='sandstone', soil='sandstone', cliff='sandstone', trees=[('palm', 1)], density=.04, **DESERT)
B('desert_spires', 'Desert Spires', 'lowland hills', 'H', 'A-D', .8, top='sand', soil='sandstone', trees=[('sand_spire', 1)], density=.05, **DESERT)
B('desert_canyon', 'Desert Canyon', 'steep', 'W-H', 'A', 1.5, top='sand', soil='sandstone', body='sandstone', cliff='sandstone', density=0, **DESERT)
B('stratified_desert', 'Stratified Desert', 'plateau', 'H', 'A', 1.4, top='sand', soil='terracotta_yellow', body='bands', cliff='terracotta_yellow', density=0, **DESERT)
B('danakil', 'Danakil', 'lowland', 'H', 'A', .3, top='salt', soil='salt', trees=[('sulfur_vent', 2), ('hot_pool', 1)], density=.08, dry=True, sky='desert', ambient='steam', open=True)

# ------------------------------------------------------------------------------------------------- badlands and canyons
BAD = dict(dry=True, sky='savanna', weather='sand', ambient='dust', open=True)
B('badlands', 'Badlands', 'hills highland', 'H', 'A-D', 2, top='red_sand', soil='terracotta_orange', body='bands', cliff='terracotta_orange', trees=[('cactus', 1)], density=.01, plants=[('dead_bush', .01)], **BAD, grass='#90814d', leaves='#9e814d')
B('wooded_badlands', 'Wooded Badlands', 'plateau', 'W-H', 'D', 1.4, top='grass', soil='terracotta_orange', body='bands', cliff='terracotta_red', trees=[('oak', 1), ('acacia', 1)], density=.12, plants=[('dry_grass', .2)], dry=True, sky='savanna', open=True, grass='#90814d', leaves='#9e814d')
B('hoodoo_canyon', 'Hoodoo Canyon', 'steep plateau', 'W-H', 'A-D', 1.4, top='red_sand', soil='terracotta_orange', body='bands', cliff='terracotta_orange', trees=[('hoodoo', 1)], density=.12, **BAD)
B('red_rock_canyon', 'Red Rock Canyon', 'steep', 'W-H', 'D', 1.4, top='red_sand', soil='terracotta_red', body='terracotta_red', cliff='terracotta_red', density=0, **BAD)
B('white_mesa', 'White Mesa', 'plateau', 'W-H', 'A', 1, top='terracotta_white', soil='terracotta_white', body='terracotta_white', cliff='terracotta_white', density=0, **BAD)
B('painted_mountains', 'Painted Mountains', 'mountain steep', 'W-H', 'A-D', 1.5, top='terracotta_orange', soil='terracotta_orange', body='bands', cliff='terracotta_red', density=0, **BAD)
B('stone_canyon', 'Stone Canyon', 'steep', 'C-T', 'A-M', 1.5, top='stone', soil='stone', cliff='granite', trees=[('pine', 1)], density=.03, open=True)
B('snowy_badlands', 'Snowy Badlands', 'hills highland', 'C', 'A', .8, top='snow', soil='terracotta_orange', body='bands', cliff='terracotta_orange', snow=True, density=0, sky='frost', weather='snow', open=True)

# ------------------------------------------------------------------------------------------------------------- mountains
B('rocky_mountains', 'Rocky Mountains', 'mountain', 'C-T', 'D-M', 2, top='grass', cliff='stone', trees=[('spruce', 1), ('pine', 1)], density=.1, plants=[('tall_grass', .15)])
B('snowy_peaks', 'Snowy Peaks', 'peak', '*', '*', 3, top='snow', soil='snow', cliff='stone', snow=True, density=0, sky='frost', ambient='snow', weather='snow')
B('jagged_peaks', 'Jagged Peaks', 'peak steep', 'F', 'D-V', 2, top='snow', soil='stone', cliff='stone', snow=True, density=0, sky='frost', ambient='snow', weather='snow', e=[0, .25])
B('glacier', 'Glacier', 'peak highland mountain', 'F', 'M-V', 1.4, top='snow', soil='blue_ice', body='blue_ice', cliff='blue_ice', snow=True, density=0, sky='frost', ambient='snow', weather='snow')
B('glacial_chasm', 'Glacial Chasm', 'steep', 'F', 'M-V', 1.2, top='snow', soil='blue_ice', body='blue_ice', cliff='blue_ice', snow=True, density=0, sky='frost', weather='snow')
B('icy_crags', 'Icy Crags', 'steep mountain', 'F', 'A-M', 1.2, top='snow', soil='stone', cliff='ice', snow=True, trees=[('ice_spike', 1)], density=.03, sky='frost', weather='snow')
B('stone_spires', 'Stone Spires', 'mountain highland', 'C-T', 'A-M', .8, top='grass', cliff='stone', trees=[('stone_spire', 1)], density=.1, plants=[('tall_grass', .15)], open=True, sky='storm')
B('yosemite_cliffs', 'Yosemite Cliffs', 'steep', 'T', 'M-V', 1.4, top='grass', soil='granite', body='granite', cliff='granite', trees=[('pine', 2), ('fir', 1)], density=.1)
B('haze_mountain', 'Haze Mountain', 'mountain', 'T', 'We-V', 1, top='grass', cliff='stone', trees=[('spruce', 1)], density=.08, plants=[('fern', .1)], sky='storm', always='rain')
B('huangshan_highlands', 'Huangshan Highlands', 'mountain steep', 'T-W', 'We-V', 1, top='grass', cliff='granite', soil='granite', trees=[('stone_spire', 2), ('pine', 2)], density=.14, plants=[('fern', .1)], sky='storm')
B('red_mountains', 'Red Mountains', 'mountain', 'W', 'D-M', 1.2, top='red_sand', soil='terracotta_red', cliff='terracotta_red', trees=[('pine', 1)], density=.04, sky='savanna')
B('forested_highlands', 'Forested Highlands', 'highland mountain', 'T', 'M-We', 2, top='grass', trees=[('spruce', 2), ('oak', 1), ('fir', 1)], density=.4, plants=[('fern', .1)])
B('taiga_crags', 'Taiga Crags', 'steep mountain', 'C', 'M-V', 1.4, top='grass', cliff='stone', trees=[('spruce', 1)], density=.2, plants=[('fern', .08)])
B('arid_highlands', 'Arid Highlands', 'highland plateau mountain', 'W-H', 'A-D', 1.6, top='red_sand', soil='terracotta_orange', cliff='terracotta_orange', trees=[('bush', 1)], density=.02, plants=[('dry_grass', .15)], dry=True, sky='savanna', open=True)
B('towering_cliffs', 'Towering Cliffs', 'steep', 'T', 'D-M', 1.4, top='grass', cliff='stone', soil='gravel', density=.02, trees=[('spruce', 1)], plants=[('tall_grass', .1)])
B('tibesti', 'Saharan Mountains', 'mountain peak', 'H', 'A', 1.2, top='basalt', soil='basalt', cliff='basalt', density=0, dry=True, sky='desert', weather='sand', ambient='dust')

# ------------------------------------------------------------------------------------------------ volcanoes, hot springs
B('volcano', 'Volcano', 'volcano', 'C-H', '*', 2, top='basalt', soil='basalt', body='basalt', cliff='basalt', crater='magma', trees=[('magma_vent', 1), ('obsidian_spike', 1)], density=.04, nogoblins=True, dry=True, sky='ashen', weather='ash', ambient='embers', temp=(48, 30))
B('caldera_lake', 'Caldera Lake', 'crater', '*', '*', 1, top='basalt', soil='basalt', bed='black_sand', plants=[('seagrass', .05)], sky='default')
B('ice_volcano', 'Ice Volcano', 'volcano', 'F', '*', 2, top='snow', soil='basalt', body='basalt', cliff='basalt', crater='magma', snow=True, trees=[('magma_vent', 1)], density=.02, nogoblins=True, sky='frost', weather='snow', ambient='steam')
B('ash_plains', 'Ash Plains', 'ashland', 'T-H', '*', 2, top='ash', soil='basalt', body='basalt', trees=[('burnt', 2), ('basalt_columns', 1)], density=.06, plants=[('dead_bush', .01)], dry=True, sky='ashen', weather='ash', ambient='embers', open=True)
B('geothermal_basin', 'Geothermal Basin', 'highland plateau', 'C', 'D-M', .5, top='terracotta_white', soil='marble', trees=[('hot_pool', 3), ('geyser', 1)], density=.12, plants=[('dry_grass', .05)], sky='default', ambient='steam', open=True, grass='#9aa86a')
B('thermal_taiga', 'Thermal Taiga', 'lowland hills', 'F-C', 'We-V', .6, top='snow', soil='dirt', snow=True, trees=[('spruce', 3), ('hot_pool', 1), ('onsen_stones', .5)], density=.35, sky='frost', ambient='steam', grass='#7fa98a')
B('mud_pools', 'Mud Pools', 'ashland', 'F-T', '*', 1, top='mud', soil='mud', bed='mud', trees=[('mud_mound', 2), ('hot_pool', 1)], density=.12, sky='ashen', ambient='steam', open=True)

# ------------------------------------------------------------------------------------------------------------------ cold
B('snowy_plains', 'Snowy Plains', 'lowland', 'F', 'M-V', 2, top='snow', trees=[('spruce', 1)], density=.02, snow=True, sky='frost', ambient='snow', weather='snow', open=True)
B('ice_spikes', 'Ice Spikes', 'lowland', 'F', 'A-M', .7, top='snow', soil='snow', trees=[('ice_spike', 1)], density=.12, snow=True, sky='frost', weather='snow', open=True)
B('wintry_forest', 'Wintry Forest', 'lowland hills', 'F', 'We-V', 1.2, top='snow', trees=[('oak', 1), ('birch', 1), ('spruce', 1), ('ice_boulder', .3)], density=.4, snow=True, sky='frost', ambient='snow', weather='snow')
B('frozen_pine_taiga', 'Frozen Pine Taiga', 'hills highland', 'F', 'M-We', 1.2, top='snow', trees=[('pine', 1)], density=.35, snow=True, sky='frost', ambient='snow', weather='snow')
B('red_tundra', 'Red Tundra', 'lowland hills', 'F-C', 'D-M', .8, top='podzol', soil='dirt', density=0, plants=[('heather', .2), ('dry_grass', .1)], open=True, sky='frost', weather='snow', grass='#a08a5a')


def build():
    out = []
    for name, label, cls, t, m, weight, look in rows:
        at = {'class': cls}
        tr, mr = span(T_BANDS, t, ORDER_T), span(M_BANDS, m, ORDER_M)
        if tr: at['t'] = tr
        if mr: at['m'] = mr
        for k in ('c', 'e', 'w', 'alt'):
            if k in look: at[k] = look.pop(k)
        b = {'name': name, 'label': label, 'at': at, 'weight': weight}
        tb, mb = mid(t, ORDER_T), mid(m, ORDER_M)
        grass = look.pop('grass', None) or GRASS[tb][ORDER_M.index(mb)]
        b['grass'], b['leaves'] = grass, look.pop('leaves', None) or leaves_of(grass)
        temp = look.pop('temp', None)
        band = (t or 'T').split('-')[0] if t != '*' else 'T'
        if look.get('snow'): band = 'F'
        day, night = temp or TEMP[band]
        for k in ('top', 'soil', 'body', 'cliff', 'bed', 'crater'):
            if look.get(k): b[k] = look.pop(k)
            else: look.pop(k, None)
        if look.pop('snow', None): b['snow'] = True
        b['trees'] = [[n, w] for n, w in look.pop('trees', [])]
        b['density'] = look.pop('density', 0)
        b['plants'] = [{'b': n, 'p': p} for n, p in look.pop('plants', []) if p > 0]
        b['temp'], b['night'] = day, night
        for k in ('wet', 'dry', 'open', 'nogoblins'):
            if look.pop(k, None): b[k] = True
        for k in ('sky', 'weather', 'ambient', 'always'):
            v = look.pop(k, None)
            if v: b[k] = v
        assert not look, (name, look)
        out.append(b)
    return out


if __name__ == '__main__':
    root = os.path.join(os.path.dirname(__file__), '..', '..')
    path = os.path.join(root, 'shared', 'resources', 'biomes.json')
    d = json.load(open(path))
    d['list'] = build()
    names = [b['name'] for b in d['list']]; assert len(names) == len(set(names)), 'two biomes with one name'
    keys = list(d.keys())
    lines = ['{']
    for i, k in enumerate(keys):
        end = ',' if i < len(keys) - 1 else ''
        if isinstance(d[k], list):
            lines.append('  %s: [' % json.dumps(k))
            lines += ['    ' + json.dumps(b) + (',' if q < len(d[k]) - 1 else '') for q, b in enumerate(d[k])]
            lines.append('  ]' + end)
        else:
            lines.append('  %s: %s%s' % (json.dumps(k), json.dumps(d[k]), end))
    lines.append('}')
    open(path, 'w').write('\n'.join(lines) + '\n')
    print(len(d['list']), 'biomes written')
