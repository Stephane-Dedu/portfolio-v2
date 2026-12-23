// LiveHound: its mark, a hound's head, blown up into a bust. The outline is inflated like a
// balloon (thick where the shape is wide, thin at the muzzle), the ear is a flap raised over it,
// and the mark's own markings carry the light. The collar runs hot: in LiveHound it is the part
// that lights up when a case is open.

import { Cloud, rng, type Shape } from './shapes';

// Paths of the LiveHound mark (viewBox 0 0 1776 1147)
const BODY =
  'M1744 470C1741 464 1746 468 1736 461C1726 454 1699 435 1682 425C1665 415 1645 408 1634 402C1623 396 1626 394 1614 387C1602 380 1576 370 1563 362C1550 354 1544 346 1536 342C1528 338 1528 341 1517 335C1506 329 1482 316 1472 308C1462 300 1461 303 1456 289C1451 275 1446 236 1443 222C1440 208 1444 218 1435 207C1426 196 1404 173 1387 156C1370 139 1345 116 1330 104C1315 92 1319 94 1299 86C1279 78 1241 63 1211 54C1181 45 1137 34 1119 30C1101 26 1112 32 1102 31C1092 30 1084 24 1059 24C1034 24 982 25 953 30C924 35 900 48 884 56C868 64 867 76 854 81C841 86 822 81 805 84C788 87 764 96 751 101C738 106 743 104 727 117C711 130 674 165 656 178C638 191 631 190 622 195C613 200 616 203 603 211C590 219 554 236 542 243C530 250 538 250 528 256C518 262 492 272 481 278C470 284 470 291 459 294C448 297 428 292 412 296C396 300 379 314 366 320C353 326 342 327 333 333C324 339 315 351 309 356C303 361 308 359 295 363C282 367 251 376 231 381C211 386 188 388 175 391C162 394 161 398 154 399C147 400 145 398 135 400C125 402 110 409 96 412C82 415 60 418 49 420C38 422 36 424 32 427C28 430 25 435 24 439C23 443 25 448 27 452C29 456 32 460 37 465C42 470 51 473 59 480C67 487 76 497 87 506C98 515 107 517 126 533C145 549 177 577 203 602C229 627 265 664 282 683C299 702 292 699 305 714C318 729 342 752 361 775C380 798 398 828 416 852C434 876 459 904 470 919C481 934 474 930 483 943C492 956 504 969 521 997C538 1025 575 1090 588 1111C601 1132 594 1118 597 1120C600 1122 603 1123 606 1123C609 1123 613 1122 616 1120C619 1118 617 1122 624 1112C631 1102 651 1075 659 1062C667 1049 666 1044 674 1033C682 1022 700 1003 709 994C718 985 720 982 727 979C734 976 744 978 750 976C756 974 752 982 765 969C778 956 814 916 827 900C840 884 840 886 844 875C848 864 844 847 848 836C852 825 852 823 866 810C880 797 919 767 934 756C949 745 949 751 957 746C965 741 962 734 981 725C1000 716 1048 697 1071 690C1094 683 1107 682 1120 683C1133 684 1136 685 1150 693C1164 701 1194 724 1207 732C1220 740 1221 738 1229 739C1237 740 1246 740 1254 739C1262 738 1265 734 1279 733C1293 732 1323 729 1340 731C1357 733 1372 740 1382 744C1392 748 1392 752 1401 754C1410 756 1418 758 1437 757C1456 756 1494 752 1513 748C1532 744 1539 737 1550 734C1561 731 1569 732 1579 728C1589 724 1601 720 1611 712C1621 704 1628 699 1641 683C1654 667 1682 630 1692 616C1702 602 1698 604 1702 598C1706 592 1710 594 1718 582C1726 570 1742 540 1748 526C1754 512 1753 508 1752 499C1751 490 1747 476 1744 470Z';
const SHADING =
  'M1149 615C1144 608 1141 604 1134 598C1127 592 1117 584 1107 579C1097 574 1082 567 1076 565C1070 563 1073 565 1072 566C1071 567 1070 567 1072 572C1074 577 1096 596 1082 598C1068 600 1011 589 989 583C967 577 960 562 950 564C940 566 935 587 928 596C921 605 916 610 908 616C900 622 889 628 881 632C873 636 865 637 858 638C851 639 846 639 840 638C834 637 827 636 819 633C811 630 802 620 794 621C786 622 776 637 773 642C770 647 768 644 774 649C780 654 798 666 807 671C816 676 819 676 827 677C835 678 850 677 855 678C860 679 868 668 857 682C846 696 808 742 792 763C776 784 764 799 761 808C758 817 770 816 773 818C776 820 762 832 780 818C798 804 845 758 878 733C911 708 966 679 977 668C988 657 949 667 943 666C937 665 940 664 940 663C940 662 936 663 945 659C954 655 982 645 997 641C1012 637 1021 635 1037 633C1053 631 1078 631 1094 631C1110 631 1123 633 1133 635C1143 637 1150 640 1155 641C1160 642 1162 644 1161 640C1160 636 1154 622 1149 615ZM1583 511C1578 506 1574 514 1573 519C1572 524 1573 531 1575 540C1577 549 1585 564 1585 574C1585 584 1583 586 1576 597C1569 608 1554 630 1544 642C1534 654 1525 661 1515 669C1505 677 1477 690 1482 692C1487 694 1526 683 1543 678C1560 673 1572 670 1582 664C1592 658 1592 656 1603 643C1614 630 1639 597 1646 587C1653 577 1649 585 1645 582C1641 579 1628 573 1621 568C1614 563 1610 562 1604 552C1598 542 1588 516 1583 511ZM1704 493C1703 490 1698 485 1693 482C1688 479 1680 474 1672 473C1664 472 1655 473 1646 475C1637 477 1624 480 1620 485C1616 490 1622 500 1624 505C1626 510 1629 518 1632 518C1635 518 1637 508 1640 505C1643 502 1640 499 1650 498C1660 497 1690 498 1699 497C1708 496 1705 496 1704 493ZM736 176C718 190 645 249 623 270C601 291 607 293 603 302C599 311 598 317 597 324C596 331 593 336 597 342C601 348 612 351 619 362C626 373 632 392 640 406C648 420 650 427 665 444C680 461 715 491 730 506C745 521 752 533 755 535C758 537 754 528 750 520C746 512 741 501 728 484C715 467 687 438 674 416C661 394 657 367 650 351C643 335 635 326 632 319C629 312 632 311 634 306C636 301 633 300 645 287C657 274 690 243 704 226C718 209 727 195 732 187C737 179 754 162 736 176ZM984 163C986 156 974 168 968 173C962 178 953 188 947 196C941 204 937 211 933 220C929 229 925 241 923 250C921 259 920 264 919 275C918 286 917 293 919 313C921 333 928 373 930 397C932 421 932 440 930 459C928 478 926 494 921 513C916 532 902 564 901 570C900 576 912 558 917 550C922 542 926 536 931 523C936 510 944 488 948 470C952 452 954 433 955 418C956 403 956 397 955 380C954 363 948 335 947 315C946 295 946 278 948 261C950 244 953 230 959 214C965 198 982 170 984 163Z';
const MARKINGS =
  'M738 810C735 808 734 807 731 807C728 807 724 808 723 809C722 810 722 814 722 816C722 818 726 820 726 823C726 826 731 824 724 834C717 844 691 874 682 883C673 892 675 889 670 889C665 889 658 882 654 882C650 882 649 884 648 886C647 888 647 892 648 895C649 898 652 901 655 903C658 905 662 908 668 908C674 908 681 910 691 904C701 898 716 883 726 872C736 861 744 848 748 839C752 830 749 826 747 821C745 816 741 812 738 810ZM856 680C867 659 835 679 827 678C819 677 816 677 807 672C798 667 784 643 770 648C756 653 736 686 723 702C710 718 688 732 690 746C692 760 720 776 732 786C744 796 738 823 759 805C780 787 845 701 856 680ZM1306 337C1307 327 1287 285 1282 274C1277 263 1287 271 1278 271C1269 271 1245 272 1229 275C1213 278 1188 282 1184 287C1180 292 1197 301 1206 307C1215 313 1226 319 1238 324C1250 329 1266 333 1277 335C1288 337 1305 347 1306 337ZM1230 119C1232 124 1268 149 1285 165C1302 181 1317 192 1329 215C1341 238 1346 274 1357 301C1368 328 1401 353 1398 375C1395 397 1354 420 1339 434C1324 448 1316 453 1306 458C1296 463 1305 460 1281 463C1257 466 1191 469 1164 473C1137 477 1129 483 1118 488C1107 493 1104 497 1098 503C1092 509 1086 516 1082 523C1078 530 1074 539 1072 545C1070 551 1062 552 1071 560C1080 568 1115 583 1128 592C1141 601 1144 606 1150 615C1156 624 1153 633 1166 645C1179 657 1206 680 1226 686C1246 692 1286 687 1286 683C1286 679 1240 666 1228 660C1216 654 1217 653 1214 650C1211 647 1211 646 1212 643C1213 640 1215 637 1218 635C1221 633 1223 631 1228 630C1233 629 1240 628 1246 628C1252 628 1238 621 1267 633C1296 645 1384 690 1418 700C1452 710 1458 698 1472 694C1486 690 1493 684 1503 677C1513 670 1522 663 1530 655C1538 647 1546 639 1554 629C1562 619 1570 606 1575 597C1580 588 1584 584 1584 574C1584 564 1576 549 1574 540C1572 531 1571 525 1572 519C1573 513 1580 511 1582 506C1584 501 1580 492 1581 487C1582 482 1582 479 1585 475C1588 471 1591 467 1596 463C1601 459 1611 455 1614 453C1617 451 1642 466 1615 449C1588 432 1480 371 1449 352C1418 333 1433 341 1427 336C1421 331 1418 328 1414 322C1410 316 1409 318 1404 303C1399 288 1390 248 1385 234C1380 220 1384 228 1375 218C1366 208 1346 188 1333 176C1320 164 1310 156 1300 149C1290 142 1282 138 1270 133C1258 128 1228 114 1230 119Z';
const COLLAR =
  'M748 849C742 845 752 842 744 850C736 858 702 888 700 900C698 912 726 920 734 922C742 924 740 920 748 912C756 904 780 884 780 874C780 864 754 853 748 849ZM356 375C346 380 353 375 354 384C355 393 358 409 364 429C370 449 379 480 389 505C399 530 410 556 422 579C434 602 444 621 459 644C474 667 493 696 511 719C529 742 545 761 565 783C585 805 614 833 632 849C650 865 662 875 670 881C678 887 670 890 678 884C686 878 708 853 715 844C722 835 732 841 723 829C714 817 676 790 658 772C640 754 626 739 612 724C598 709 591 700 576 681C561 662 538 628 524 607C510 586 504 575 493 554C482 533 467 502 458 479C449 456 443 440 437 419C431 398 425 363 421 352C417 341 424 347 413 351C402 355 366 370 356 375Z';
// The ear, traced along the two shading strokes that outline it
const EAR = 'M736 176L640 282L600 335L655 430L755 535L835 585L901 572L942 470L950 340L948 250L984 163L860 118Z';

const VIEW = [1776, 1147] as const;
const PX = 0.25; // raster pixels per unit of the mark
const W = Math.round(VIEW[0] * PX) + 4;
const H = Math.round(VIEW[1] * PX) + 4;
const WIDTH = 4; // of the sculpture, in world units
const UNIT = WIDTH / (VIEW[0] * PX); // world units per raster pixel
const LIFT = 1.9; // height of its middle
const DEPTH = 0.52; // half the thickness of the skull
// Shade of each region, on its surface and along its edges: outside, coat, shading, marking, collar
const COAT = [0, -0.48, 0.7, 1.2, 3.2];
const LINE = [0, 0.3, 0.85, 1.3, 3.2];

/** Coverage of a path on the raster, 0 or 1 per pixel */
function mask(path: string) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(PX, 0, 0, PX, 2, 2);
  ctx.fill(new Path2D(path));
  const { data } = ctx.getImageData(0, 0, W, H);
  const ink = new Uint8Array(W * H);
  for (let i = 0; i < ink.length; i++) ink[i] = data[i * 4 + 3] >> 7;
  return ink;
}

/** Distance from each inked pixel to the outline (two passes, close enough to Euclidean) */
function depthInside(ink: Uint8Array) {
  const d = new Float32Array(W * H);
  for (let i = 0; i < d.length; i++) d[i] = ink[i] * 1e6;
  const near = (i: number, j: number, step: number) => {
    if (d[j] + step < d[i]) d[i] = d[j] + step;
  };
  for (let i = W + 1; i < W * H - W - 1; i++) {
    near(i, i - 1, 1), near(i, i - W, 1), near(i, i - W - 1, Math.SQRT2), near(i, i - W + 1, Math.SQRT2);
  }
  for (let i = W * H - W - 2; i > W; i--) {
    near(i, i + 1, 1), near(i, i + W, 1), near(i, i + W + 1, Math.SQRT2), near(i, i + W - 1, Math.SQRT2);
  }
  return d;
}

/** Box blur, run a few times: rounds the ridges the distance leaves along the middle */
function blur(field: Float32Array, radius: number, passes: number) {
  let a = field;
  for (let p = 0; p < passes * 2; p++) {
    const b = new Float32Array(W * H);
    const [step, lines, length, stride] = p % 2 ? [W, W, H, 1] : [1, H, W, W];
    for (let l = 0; l < lines; l++) {
      let sum = 0;
      const start = l * stride;
      for (let k = 0; k <= radius; k++) sum += a[start + k * step];
      for (let k = 0; k < length; k++) {
        b[start + k * step] = sum / (radius * 2 + 1);
        if (k + radius + 1 < length) sum += a[start + (k + radius + 1) * step];
        if (k >= radius) sum -= a[start + (k - radius) * step];
      }
    }
    a = b;
  }
  return a;
}

export function houndShape(n: number): Shape {
  const r = rng(505);
  const c = new Cloud();
  const body = mask(BODY);
  const shading = mask(SHADING);
  const markings = mask(MARKINGS);
  const collar = mask(COLLAR);
  const ear = blur(new Float32Array(mask(EAR)), 2, 2);
  const band = blur(new Float32Array(collar), 1, 1);

  // Half thickness at each pixel: a dome over the distance to the outline
  const inside = depthInside(body);
  const dome = blur(
    inside.map((d) => Math.sqrt(1 - (1 - Math.min(d / 84, 1)) ** 2)),
    4,
    2,
  );
  const thick = dome.map((v, i) => (body[i] ? v * DEPTH + ear[i] * 0.1 + band[i] * 0.05 : 0));

  // Where a point can go: pixels of the head, more of them where the surface is steep
  const inked: number[] = [];
  const lines: number[] = [];
  // What each pixel is: 0 outside, 1 coat, 2 shading, 3 white marking, 4 collar
  const region = new Uint8Array(W * H);
  for (let i = 0; i < region.length; i++) region[i] = collar[i] ? 4 : markings[i] ? 3 : shading[i] ? 2 : body[i];
  for (let i = W + 1; i < W * H - W - 1; i++) {
    if (!body[i]) continue;
    inked.push(i);
    const own = region[i];
    const differs = (j: number) => region[j] !== own && (own > 1 || region[j] === 0);
    if (differs(i + 1) || differs(i - 1) || differs(i + W) || differs(i - W)) lines.push(i);
  }
  // It looks to the left, at the text beside it
  const put = (i: number, side: number, shade: number) => {
    const x = (i % W) + r() - 0.5;
    const y = Math.floor(i / W) + r() - 0.5;
    c.add((W / 2 - x) * UNIT, LIFT + (H / 2 - y) * UNIT, side * thick[i], shade);
  };

  for (let k = 0; k < n * 1.25; ) {
    const i = inked[Math.floor(r() * inked.length)];
    const sx = (thick[i + 1] - thick[i - 1]) / (2 * UNIT);
    const sy = (thick[i + W] - thick[i - W]) / (2 * UNIT);
    const area = Math.sqrt(1 + sx * sx + sy * sy);
    if (r() > Math.min(area, 3) / 3) continue;
    // The dark coat takes fewer points than the markings, so they stand out like on the mark
    if (region[i] === 1 && r() < 0.35) continue;
    k++;
    // Lit from above: the part of the surface that looks up is brighter
    const up = sy / area;
    const side = r() < 0.6 ? 1 : -1;
    // The ear hangs over the head: brighter on its own, with a shadow just outside its edge
    const flap = region[i] === 1 ? ear[i] * 0.22 - ear[i] * (1 - ear[i]) * 1.4 : 0;
    put(i, side, COAT[region[i]] + flap + up * 0.5);
  }
  // Outline, eye, ear and markings, drawn harder so the head reads from afar
  for (let k = 0; k < n * 0.16; k++) {
    const i = lines[Math.floor(r() * lines.length)];
    put(i, r() < 0.6 ? 1 : -1, LINE[region[i]]);
  }

  const shape = c.finish(n, r);
  let top = 0;
  for (let i = 1; i < shape.pos.length; i += 3) top = Math.max(top, shape.pos[i]);
  // The leader line starts on the skull, which isn't in the middle
  return { ...shape, mark: [(W / 2 - 1060 * PX) * UNIT, top + 0.14, 0] };
}
