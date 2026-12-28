"""The street of Saints Cyril and Methodius, after Street View: the garage "24 July" with Ragusa on its roof, which the
map only knows as a place to park, the houses beside it, and the ground before the malls. Runs after `corners.py`, once."""
from shapely import Polygon
from corners import BUSH, FLATS, FIR, Ground, OFFICE, PLANE, PLAZA, LOT, ROAD, SHOP, VERGE, WALK

RAGUSA = [(-64.6, 830.5), (-107.4, 803.8), (-134.0, 845.6), (-91.1, 872.9)]

def main():
    g = Ground()
    if any(h[4] == 119 for t in g.over(Polygon(RAGUSA)) for h in t.houses): return print('there already')
    room = Polygon(RAGUSA).buffer(9, join_style='mitre')
    g.clear(room, 'cars', 'trees'); g.clear(Polygon(RAGUSA).buffer(2), 'things', 'lamps')
    g.build(RAGUSA, SHOP, 21.2, mark=119, name='24 ЈУЛИ')
    # The two towers stand on a garage of four floors; all that was known was one long house.
    g.house(-150, 865, kind=FLATS, top=14.5, mark=116); g.house(-215, 770, kind=OFFICE, top=20.4, mark=117); g.house(-165, 795, kind=SHOP, top=5.2, mark=118)
    g.house(-480, 580, top=12.6)
    # A lawn along the garage with small trees, and round the corner where the sign of Tinex stands.
    g.lay(VERGE, [(-64.6, 830.5), (-107.4, 803.8), (-129, 790.5), (-126, 779), (-104, 793), (-56, 823), (-53, 838), (-60, 838)], spare=(ROAD, WALK))
    for x, z, tall in ((-84, 810.5, 4.6), (-94, 804.2, 5.2), (-110.5, 794.2, 4.8), (-118.5, 789.5, 5.4)): g.tree(x, z, PLANE, tall)
    # Before Diamond Mall and Ramstore it is paved up to the street.
    g.lay(PLAZA, [(-304.4, 683.2), (-261.6, 709.5), (-272.5, 727.1), (-244.8, 744.1), (-222, 727), (-224, 716), (-280, 681), (-312, 661), (-317, 672)], spare=(ROAD, WALK, LOT))
    g.lay(PLAZA, [(-424.7, 603.2), (-407.2, 617.6), (-413.8, 638), (-398, 634), (-392, 613), (-424, 593.5)], spare=(ROAD, WALK, LOT))
    for x, z, tall in ((-296, 675, 8.5), (-279, 688, 8), (-262, 700, 5), (-247, 716, 5), (-255, 722, 3.6)): g.tree(x, z, PLANE, tall)
    # Along the mall of dark planks a bed with silver firs and bushes.
    for i in range(9): x, z = -221 + i * 4.6, 729.5 + i * 2.9; g.tree(x, z, FIR if i % 3 == 0 else BUSH, 3 if i % 3 == 0 else 1.1)
    g.close()

if __name__ == '__main__': main()
