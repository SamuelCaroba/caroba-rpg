// Original 2D illustrations: deliberate outlines, broad faces and upright engraving.
export type FlatTone='light'|'mid'|'dark'|'low';
// Face indexes refer to the polygons below. Positions are optical centers,
// adjusted from the area centroid to leave room for the rotated glyph and its stroke.
export type FlatNumber = [
  value: string,
  face: number,
  x: number,
  y: number,
  small?: boolean,
  rotate?: number,
  fontSize?: number,
];
export interface FlatDiceModel {outline:string;faces:[tone:FlatTone,points:string][];seams:string;numbers:FlatNumber[]}
export const flatDiceModels:Record<number,FlatDiceModel>={
  4:{
    outline:'M50 9 113 100 10 111Z',
    faces:[['light','50,9 70,85 10,111'],['mid','50,9 113,100 70,85'],['dark','10,111 70,85 113,100']],
    seams:'M50 9 70 85 10 111 M70 85 113 100',
    numbers:[['4',0,45.1,65.8,false,-12],['3',1,76.9,63.2,true,-29],['1',2,64,98.4,true,-9]],
  },
  6:{
    outline:'M58 12Q60 11 62 12L104 34Q108 36 108 40V85Q108 89 104 92L62 113Q60 114 58 113L16 92Q12 89 12 85V40Q12 36 16 34Z',
    faces:[['light','60,12 108,36 60,63 12,36'],['mid','12,36 60,63 60,114 12,87'],['dark','108,36 60,63 60,114 108,87']],
    seams:'M12 36 60 63 108 36 M60 63V114',numbers:[['6',0,60,37,false,-10],['5',1,34,80,false,-8],['3',2,85,80,false,8]],
  },
  8:{
    outline:'M60 8 105 73Q110 79 105 83L63 114Q60 117 57 114L15 83Q10 79 15 73Z',
    faces:[['light','60,8 15,78 93,71'],['mid','60,8 93,71 107,78'],['dark','15,78 93,71 60,116'],['low','93,71 107,78 60,116']],
    seams:'M15 78 93 71 107 78 M93 71 60 116',numbers:[['8',0,55.8,54],['1',2,55.7,88.3,true,-5],['3',3,91.5,82.5,true,39,11]],
  },
  10:{
    outline:'M57 8 96 29 111 74 62 116 9 79 18 35Z',
    faces:[['light','57,8 85,41 59,77 29,45'],['mid','57,8 18,35 9,79 29,45'],['mid','57,8 96,29 111,74 85,41'],['dark','29,45 59,77 62,116 9,79'],['low','85,41 111,74 62,116 59,77']],
    seams:'M9 79 29 45 57 8 85 41 111 74 M29 45 59 77 85 41 M59 77 62 116',
    numbers:[['0',0,57.4,42.3],['3',3,37.8,78.3,true,-20],['7',4,81.1,75.6,true,20]],
  },
  12:{
    outline:'M60 7 93 17 111 45 109 79 86 105 60 117 33 106 11 81 9 45 26 18Z',
    faces:[['light','26,18 60,7 93,17 79,32 40,34'],['mid','93,17 111,45 109,79 92,62 79,32'],['dark','109,79 86,105 60,117 61,86 92,62'],['low','60,117 33,106 11,81 29,65 61,86'],['mid','11,81 9,45 26,18 40,34 29,65'],['light','40,34 79,32 92,62 61,86 29,65']],
    seams:'M40 34 79 32 92 62 61 86 29 65Z M26 18 40 34 M93 17 79 32 M109 79 92 62 M60 117 61 86 M11 81 29 65',
    numbers:[['12',5,60,55.8],['6',2,81.2,90.2,true,17],['3',4,22.3,46.6,true,-15],['7',1,97.1,44.5,true,15]],
  },
  20:{
    outline:'M60 7 107 29 112 83 60 117 8 83 13 29Z',
    faces:[['light','60,7 34,38 87,36'],['mid','60,7 13,29 34,38'],['light','60,7 87,36 107,29'],['low','13,29 8,83 34,38'],['mid','107,29 87,36 112,83'],['dark','8,83 59,87 34,38'],['mid','112,83 87,36 59,87'],['low','8,83 60,117 59,87'],['dark','112,83 59,87 60,117'],['light','34,38 87,36 59,87']],
    seams:'M60 7 34 38 87 36Z M13 29 34 38 8 83 M107 29 87 36 112 83 M34 38 59 87 87 36 M8 83 59 87 112 83 M59 87 60 117',
    numbers:[['20',9,59.2,52,false,0,20],['8',7,42.3,99.1,true,13],['2',5,33.7,69.2,true,-13],['14',6,86.6,67.1,true,13],['6',0,60.5,28.4,true]],
  },
};
