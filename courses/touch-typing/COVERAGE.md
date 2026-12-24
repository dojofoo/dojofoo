# How much evidence does each lesson provide?

The numbers below come from the prompts produced for each layout, in audit order. The 1,500 required challenges come first, including Chapter 12 directly after Chapter 10. The optional pair library follows in audit order. A slot is one checklist challenge, numbered across the entire course from 1. See [the progression study](./PROGRESSION.md) for the placement rationale and the coaching rule.

## Reading the counts

**Typed** includes spaces. **Keys** counts different non-space targets with uppercase and lowercase separate. **Moves** counts all adjacent non-space transitions within a prompt. **Pairs** counts distinct directions in those moves separately for each guide mode. For example, `aba ab` has six characters, two targets, three moves and two directions. **New** counts first appearances in the course for this layout and guide mode. A different mode starts fresh.

**Prior 3** counts individual moves for which at least three observations already occurred before starting that challenge. It approximates the opportunities for a clean baseline on the results line. No move can supply its own baseline.

**Compare** counts distinct pair and guide-mode combinations with enough evidence to compare during the row, including evidence from earlier lessons. **First** counts those becoming comparable for the first time here. **From** is the first slot in the row with any comparison. A dash means the lesson gathers evidence for later. Distinct counts do not add across rows. The optional pair library counts one pass, so a learner who repeats a set can collect additional comparisons.

The estimates use the host's comparison function, the guide choices below and one uninterrupted, correct pass. The model assigns 300 ms to each counted pair, so 67 moves clear the 20-second minimum. Two windows must each contain at least three observations from at least two different attempts. The span starts and ends on the pair. Only the latest 64 completed blocks in the same context contribute. A pair that qualifies may never need an alert. A real attempt can have fewer measured moves, an earlier retry or different timing.

The tables count the first authored pass with optional word checks off. On QWERTY and Dvorak, 1,133 challenges change on a second pass. On German QWERTZ the count is 1,134. Retries may rearrange the prompt or substitute another word. The local history records the sequence that appeared.

For comparison with earlier audits, the model selects **Hide Guide** for the 33 short checks starting at slot 9, all 80 transfer prompts and the 36 text passages. It leaves Rollover off. These 149 self-checks are an audit scenario. The learner controls both modifiers throughout the course, so counts by context can differ.

## Equal assessment opportunities

The main route has 1,500 challenges. Its 210 short code challenges give each of the 676 ordered lowercase A–Z pairs and 100 digit pairs six first-pass opportunities in six distinct challenges. Doubles count. Each direction fits inside 64 guided challenges. Within this scheduled sample the range is 6–6 and the standard deviation is zero. No visit to the optional chapter is needed. The 98 optional pair challenges give three more observations of each pair across two challenges. A retry swaps the starting key and preserves the counts.

The table below counts all first-pass lowercase pairs, including ordinary words, with overlaps, direction and case preserved. The coefficient of variation is the population standard deviation of the 676 counts divided by their mean.

| QWERTY route | Pairs absent | Minimum | Median | Maximum | Coefficient of variation |
| --- | ---: | ---: | ---: | ---: | ---: |
| Earlier main course | 323 | 0 | 1 | 345 | 2.28 |
| Main course through Chapter 10 | 0 | 6 | 8 | 374 | 1.62 |
| Main course including Chapter 12 | 0 | 6 | 8 | 512 | 1.71 |
| Scheduled code checks alone | 0 | 6 | 6 | 6 | 0 |

Normal prose still favours common movements. For example, `th` occurs 502 times and `qc` six times. Both get six scheduled checks. Making every pair as frequent as `he` in the full route would require at least 346,112 lowercase pair opportunities, even before accounting for spaces. Compare the scheduled sample for balanced exposure. Use new words and passages to investigate transfer.

| Additional targeted work | Distinct targets | Visits each |
| --- | ---: | ---: |
| Row, Shift, digit and symbol contrasts, both directions | 94 | 6 |
| Wide reaches and matched changes of approach | 14 | 6 |
| Spelling groups in words | 60 | 6 |

The contrasts include all 15 initial target pairs, 14 capital pairs, five digit pairs and 13 symbol pairs on US QWERTY in both directions. The three early rows follow physical positions on other layouts. German symbol substitutions stay on supported keys. See [the course comparison](./PROGRESSION.md#the-three-edclub-routes) for the named spelling groups. A visit is one scheduled opportunity. Errors, pauses, settings, skips and extra attempts affect usable observations.

## Two and three targets

A code like `obw` measures O to B and B to W. Across one main pass the balanced codes supply 2,028 different letter triples and 300 digit triples. With prose and other exercises, QWERTY contains 3,356 distinct lowercase triples and 308 digit triples. Some appear only on a retry.

Each starting pair occurs in three stages. Successive passes step three places through its possible endings. The first nine complete letter-code passes and the first four complete number-code passes reach all 17,576 letter and 1,000 digit triples respectively. Over 26 letter passes or ten digit passes each triple appears three times. This is an addressable set for practice. Exhausting it is unnecessary for completion. There is no claim of equal frequency for arbitrary longer strings, every combination of symbols, or the learner’s actual attempts.

In the difficult-reach comparison, `y,u` and `y, u` share three target keys. Preserve the thumb tap. Compare each against its own control, `i,u` or `i, u`. The time from comma to U includes Space in the second condition. For `tce`, compare C to E after T against C to E after R. Compare clean median times alongside first-try errors. The test can reveal a timing difference but cannot establish which finger moved or why.

## Reproduce the inventory

Run `node courses/touch-typing/index-practice.mjs --audit /tmp/typing-coverage` from the repository. Omit the directory for validation only. The command renders the authored prompts, checks the drill index and exhausts the code rotations. It uses no personal history.

Each layout has a sequence CSV and a slot CSV. Exact key IDs include any Space. The second column groups the other targets for comparison. The inventory includes every observed two- and three-target pattern with up to one intervening space per gap, plus the designated four-letter word targets. Guided, independent and optional totals count first-pass occurrences. The check, contrast and word columns list scheduled slots. In the rotation column, `1118@2` means slot 1118 on its second pass. Slots start at 1. Use the slot table to find the lesson and challenge.

The 300 ms simulation produces 1,014 main-course comparisons on QWERTY, up from 947 before Chapter 12. At 200, 450 and 500 ms it yields 1,013, 1,015 and 1,015 respectively. All 776 core pairs qualify by the sixth scheduled check under each timing assumption on all three layouts. The comparison counts include any qualifying ordinary practice. The first pass has 45,275 characters on QWERTY, about 302 minutes at 30 WPM, plus 26 minutes for the optional chapter. Chapter 12 contributes 4,530 characters, about 30 minutes at that pace. Estimates exclude reading, breaks, corrections and retries.

## Coverage of frequent words and movements through Chapter 10

The [frequency table](./FREQUENCIES.csv) ranks the top 100 lowercase pairs and top 25 three-letter groups for each layout. See [the corpus method](./PROGRESSION.md#which-words-get-repeated). The guided counts include scheduled codes and exclude the optional library. Distinct word counts exclude code and contrast challenges and require a lowercase word of at least three letters present in the reference list. The comparison column uses the first qualifying guided slot for a pair.

| Layout | Top 100 guided pair occurrences | Pairs comparable at 300 ms | Pairs in ≥3 different guided words | Pairs in ≥1 unguided word | Top 25 triples seen ≥4 times with guide |
| --- | ---: | ---: | ---: | ---: | ---: |
| QWERTY | 8,605 | 100 | 100 | 100 | 25 |
| Dvorak | 8,618 | 100 | 100 | 100 | 25 |
| QWERTZ (DE) | 9,199 | 100 | 100 | 100 | 25 |

First exposure and mastery are different measurements. An unfamiliar word without the guide supplies a transfer opportunity. It cannot establish retention on its own.

## QWERTY

| Chapter | Slots | Typed | Keys | Moves | Pairs | New | Prior 3 | Compare | First | From |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home row | 1–32 | 709 | 10 | 291 | 52 | 52 | 105 | 8 | 8 | 22 |
| Reach and return | 33–99 | 1509 | 22 | 716 | 108 | 85 | 520 | 37 | 29 | 37 |
| Outer fingers | 100–171 | 1662 | 30 | 754 | 150 | 104 | 513 | 27 | 23 | 107 |
| Lowercase practice | 172–340 | 4157 | 26 | 2138 | 253 | 148 | 1636 | 97 | 79 | 174 |
| Combine fingers | 341–443 | 2971 | 30 | 1484 | 304 | 70 | 1199 | 113 | 64 | 343 |
| Everyday typing | 444–762 | 9131 | 59 | 4978 | 602 | 358 | 4123 | 267 | 187 | 444 |
| Numbers and prices | 763–992 | 6429 | 49 | 3421 | 417 | 183 | 2693 | 282 | 213 | 772 |
| Symbols and paths | 993–1211 | 6581 | 65 | 3576 | 446 | 215 | 2833 | 279 | 189 | 996 |
| Tricky sequences | 1212–1384 | 4851 | 28 | 2732 | 322 | 65 | 2525 | 168 | 66 | 1213 |
| Messages and stories | 1385–1464 | 2745 | 51 | 1619 | 284 | 182 | 1105 | 94 | 89 | 1385 |
| Text passages | 1465–1500 | 4530 | 46 | 2742 | 334 | 102 | 2445 | 151 | 67 | 1465 |
| Letter and digit pairs | 1501–1598 | 3854 | 36 | 2328 | 776 | 0 | 2328 | 45 | 0 | 1502 |
| Main route | 1–1500 | 45275 | 96 | 24451 | 1564 | 1564 | 19697 | 1014 | 1014 | 22 |
| All chapters | 1–1598 | 49129 | 96 | 26779 | 1564 | 1564 | 22025 | 1014 | 1014 | 22 |

| Lesson | Slots | Typed | Keys | Moves | Pairs | New | Prior 3 | Compare | First | From |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Find the anchors | 1–9 | 198 | 2 | 71 | 6 | 6 | 38 | 0 | 0 | – |
| Home row words | 10–32 | 511 | 10 | 220 | 48 | 46 | 67 | 8 | 8 | 22 |
| Reach and return | 33–44 | 287 | 18 | 139 | 41 | 27 | 75 | 10 | 2 | 37 |
| Left index | 45–60 | 355 | 17 | 165 | 34 | 14 | 130 | 17 | 9 | 46 |
| Right index | 61–76 | 355 | 17 | 167 | 39 | 18 | 130 | 19 | 10 | 62 |
| Left middle | 77–87 | 242 | 8 | 117 | 21 | 12 | 88 | 5 | 4 | 78 |
| Right middle | 88–99 | 270 | 18 | 128 | 34 | 14 | 97 | 4 | 4 | 89 |
| Left ring | 100–110 | 239 | 10 | 114 | 16 | 15 | 77 | 3 | 3 | 107 |
| Right ring | 111–122 | 266 | 16 | 122 | 24 | 13 | 88 | 5 | 5 | 119 |
| Left little | 123–133 | 240 | 12 | 113 | 15 | 11 | 79 | 4 | 4 | 130 |
| Right little | 134–147 | 333 | 25 | 149 | 38 | 30 | 82 | 6 | 5 | 143 |
| Finding home again | 148–171 | 584 | 28 | 256 | 109 | 35 | 187 | 23 | 6 | 150 |
| The first pair | 172–180 | 223 | 12 | 102 | 16 | 4 | 71 | 3 | 2 | 174 |
| Keep the ending | 181–190 | 255 | 9 | 99 | 12 | 6 | 67 | 5 | 3 | 184 |
| Change direction | 191–201 | 265 | 10 | 114 | 20 | 7 | 87 | 8 | 2 | 191 |
| Lift and repeat | 202–212 | 275 | 12 | 132 | 19 | 6 | 107 | 10 | 3 | 202 |
| From words to a line | 213–225 | 275 | 15 | 152 | 25 | 8 | 123 | 9 | 2 | 213 |
| The missing hat | 226–255 | 746 | 21 | 386 | 88 | 23 | 294 | 23 | 11 | 228 |
| Keep the last two letters | 256–278 | 556 | 22 | 267 | 85 | 14 | 205 | 19 | 3 | 256 |
| A fish at home | 279–310 | 766 | 23 | 434 | 127 | 25 | 341 | 65 | 34 | 280 |
| A very fast plate | 311–340 | 796 | 24 | 452 | 158 | 55 | 341 | 38 | 19 | 312 |
| Left hand rolls | 341–367 | 802 | 29 | 395 | 148 | 5 | 292 | 34 | 4 | 343 |
| Right hand rolls | 368–394 | 824 | 30 | 403 | 155 | 8 | 369 | 83 | 50 | 369 |
| Change hands | 395–414 | 537 | 30 | 249 | 134 | 35 | 176 | 22 | 2 | 398 |
| Small words in a pocket | 415–443 | 808 | 21 | 437 | 118 | 22 | 362 | 29 | 8 | 416 |
| Frequent patterns | 444–467 | 667 | 23 | 365 | 122 | 22 | 331 | 58 | 25 | 444 |
| The lost and found | 468–502 | 1132 | 23 | 651 | 141 | 23 | 530 | 41 | 5 | 468 |
| The clever bell | 503–530 | 930 | 25 | 578 | 169 | 20 | 538 | 112 | 61 | 503 |
| Right Shift only | 531–540 | 222 | 9 | 72 | 12 | 3 | 52 | 4 | 0 | 540 |
| Left Shift only | 541–550 | 224 | 7 | 74 | 7 | 3 | 54 | 2 | 0 | 545 |
| Capital letters | 551–586 | 780 | 55 | 358 | 170 | 125 | 159 | 17 | 4 | 551 |
| Lowercase starts | 587–607 | 627 | 22 | 332 | 125 | 28 | 284 | 14 | 0 | 587 |
| A letter arrives | 608–644 | 1196 | 52 | 657 | 176 | 7 | 535 | 37 | 9 | 608 |
| Paper trails | 645–678 | 1051 | 51 | 613 | 163 | 3 | 606 | 97 | 47 | 645 |
| Lowercase and stops | 679–693 | 404 | 20 | 235 | 71 | 19 | 190 | 24 | 6 | 679 |
| One mark at a time | 694–716 | 601 | 40 | 306 | 86 | 6 | 247 | 21 | 4 | 695 |
| Pauses and stops | 717–735 | 501 | 36 | 290 | 131 | 25 | 255 | 60 | 25 | 717 |
| A picnic in the rain | 736–762 | 796 | 25 | 447 | 161 | 74 | 342 | 25 | 1 | 737 |
| Two digits at a time | 763–793 | 1006 | 35 | 477 | 156 | 21 | 250 | 20 | 1 | 772 |
| The number row | 794–827 | 978 | 40 | 492 | 190 | 45 | 415 | 121 | 98 | 799 |
| Prices in small steps | 828–845 | 444 | 20 | 210 | 48 | 21 | 132 | 16 | 7 | 829 |
| The night shop | 846–872 | 722 | 33 | 387 | 128 | 39 | 318 | 34 | 15 | 848 |
| The fruit shop | 873–901 | 949 | 29 | 518 | 88 | 4 | 446 | 66 | 40 | 875 |
| Small changes in lowercase | 902–917 | 369 | 19 | 167 | 30 | 1 | 160 | 14 | 2 | 903 |
| Numbers and signs | 918–945 | 661 | 30 | 393 | 92 | 44 | 243 | 19 | 12 | 923 |
| Read a price again | 946–963 | 465 | 34 | 269 | 92 | 7 | 224 | 30 | 4 | 946 |
| The last train | 964–992 | 835 | 27 | 508 | 108 | 1 | 505 | 68 | 34 | 965 |
| Open and close | 993–1009 | 462 | 29 | 253 | 84 | 40 | 171 | 12 | 0 | 996 |
| Short paths | 1010–1042 | 1075 | 30 | 580 | 134 | 37 | 367 | 22 | 3 | 1011 |
| A very slow reply | 1043–1070 | 954 | 25 | 568 | 165 | 0 | 565 | 128 | 71 | 1044 |
| Less familiar signs | 1071–1101 | 726 | 48 | 333 | 72 | 50 | 137 | 9 | 2 | 1078 |
| Symbols in context | 1102–1135 | 836 | 63 | 414 | 145 | 29 | 373 | 36 | 28 | 1110 |
| Two consonants together | 1136–1157 | 709 | 18 | 361 | 126 | 58 | 212 | 3 | 0 | 1141 |
| The kitchen band | 1158–1189 | 1077 | 26 | 585 | 145 | 0 | 531 | 21 | 1 | 1162 |
| An upside down party | 1190–1211 | 742 | 23 | 482 | 145 | 1 | 477 | 117 | 84 | 1190 |
| Same-finger reaches | 1212–1236 | 613 | 26 | 306 | 81 | 3 | 288 | 21 | 0 | 1213 |
| Night shift | 1237–1261 | 659 | 24 | 370 | 66 | 0 | 367 | 35 | 3 | 1238 |
| Uncommon neighbours | 1262–1289 | 715 | 27 | 391 | 117 | 2 | 382 | 40 | 0 | 1263 |
| A tiny circus | 1290–1314 | 780 | 26 | 455 | 129 | 44 | 351 | 28 | 1 | 1290 |
| The tiny horse | 1315–1340 | 804 | 24 | 462 | 130 | 4 | 411 | 23 | 0 | 1316 |
| Direction and repeats | 1341–1366 | 742 | 24 | 390 | 144 | 1 | 382 | 84 | 62 | 1343 |
| Library rules | 1367–1384 | 538 | 20 | 358 | 69 | 11 | 344 | 33 | 0 | 1367 |
| A familiar line | 1385–1399 | 368 | 25 | 205 | 63 | 25 | 127 | 15 | 10 | 1385 |
| The midnight market | 1400–1414 | 555 | 28 | 332 | 140 | 61 | 180 | 31 | 21 | 1400 |
| A fresh message | 1415–1430 | 470 | 42 | 256 | 98 | 38 | 160 | 31 | 11 | 1415 |
| A short paragraph | 1431–1448 | 706 | 41 | 422 | 154 | 31 | 315 | 56 | 19 | 1431 |
| A parade on wheels | 1449–1464 | 646 | 29 | 404 | 154 | 27 | 323 | 73 | 28 | 1449 |
| A shoe in the fridge | 1465–1470 | 384 | 23 | 226 | 124 | 9 | 192 | 69 | 7 | 1465 |
| The first ferry | 1471–1476 | 371 | 31 | 227 | 122 | 14 | 197 | 70 | 7 | 1471 |
| Seventeen flower pots | 1477–1482 | 672 | 25 | 412 | 170 | 18 | 350 | 91 | 11 | 1477 |
| A postcard from Lisbon | 1483–1488 | 648 | 38 | 398 | 179 | 25 | 343 | 98 | 9 | 1483 |
| The piano next door | 1489–1494 | 1145 | 25 | 683 | 194 | 7 | 640 | 125 | 17 | 1489 |
| The red scarf | 1495–1500 | 1310 | 43 | 796 | 231 | 29 | 723 | 135 | 16 | 1495 |
| Letters A to G | 1501–1521 | 938 | 20 | 567 | 189 | 0 | 567 | 27 | 0 | 1502 |
| Letters H to M | 1522–1539 | 804 | 19 | 486 | 162 | 0 | 486 | 10 | 0 | 1523 |
| Letters N to T | 1540–1560 | 868 | 19 | 525 | 175 | 0 | 525 | 8 | 0 | 1540 |
| Letters U to Z | 1561–1578 | 744 | 18 | 450 | 150 | 0 | 450 | 0 | 0 | – |
| Digits 0 to 4 | 1579–1588 | 275 | 10 | 165 | 55 | 0 | 165 | 0 | 0 | – |
| Digits 5 to 9 | 1589–1598 | 225 | 9 | 135 | 45 | 0 | 135 | 0 | 0 | – |

## Dvorak

| Chapter | Slots | Typed | Keys | Moves | Pairs | New | Prior 3 | Compare | First | From |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home row | 1–32 | 706 | 10 | 290 | 54 | 54 | 105 | 8 | 8 | 26 |
| Reach and return | 33–99 | 1488 | 22 | 701 | 98 | 70 | 520 | 37 | 29 | 37 |
| Outer fingers | 100–171 | 1659 | 30 | 755 | 157 | 102 | 514 | 24 | 20 | 107 |
| Lowercase practice | 172–340 | 4157 | 26 | 2138 | 254 | 171 | 1638 | 98 | 84 | 174 |
| Combine fingers | 341–443 | 2969 | 30 | 1482 | 305 | 68 | 1202 | 115 | 69 | 343 |
| Everyday typing | 444–762 | 9154 | 59 | 4991 | 606 | 355 | 4139 | 270 | 180 | 444 |
| Numbers and prices | 763–992 | 6429 | 49 | 3421 | 417 | 183 | 2689 | 283 | 219 | 772 |
| Symbols and paths | 993–1211 | 6581 | 65 | 3576 | 446 | 206 | 2862 | 279 | 184 | 996 |
| Tricky sequences | 1212–1384 | 4864 | 28 | 2739 | 318 | 69 | 2526 | 167 | 64 | 1214 |
| Messages and stories | 1385–1464 | 2745 | 51 | 1619 | 284 | 182 | 1113 | 94 | 87 | 1385 |
| Text passages | 1465–1500 | 4530 | 46 | 2742 | 334 | 103 | 2448 | 151 | 67 | 1465 |
| Letter and digit pairs | 1501–1598 | 3854 | 36 | 2328 | 776 | 0 | 2328 | 45 | 0 | 1502 |
| Main route | 1–1500 | 45282 | 96 | 24454 | 1563 | 1563 | 19756 | 1011 | 1011 | 26 |
| All chapters | 1–1598 | 49136 | 96 | 26782 | 1563 | 1563 | 22084 | 1011 | 1011 | 26 |

| Lesson | Slots | Typed | Keys | Moves | Pairs | New | Prior 3 | Compare | First | From |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Find the anchors | 1–9 | 198 | 2 | 71 | 6 | 6 | 38 | 0 | 0 | – |
| Home row words | 10–32 | 508 | 10 | 219 | 50 | 48 | 67 | 8 | 8 | 26 |
| Reach and return | 33–44 | 284 | 18 | 138 | 41 | 25 | 75 | 8 | 0 | 37 |
| Left index | 45–60 | 348 | 15 | 162 | 32 | 11 | 133 | 18 | 10 | 46 |
| Right index | 61–76 | 350 | 15 | 164 | 35 | 10 | 132 | 20 | 11 | 62 |
| Left middle | 77–87 | 239 | 9 | 114 | 20 | 12 | 85 | 4 | 4 | 78 |
| Right middle | 88–99 | 267 | 15 | 123 | 30 | 12 | 95 | 6 | 4 | 89 |
| Left ring | 100–110 | 237 | 14 | 114 | 17 | 7 | 79 | 3 | 3 | 107 |
| Right ring | 111–122 | 266 | 14 | 122 | 24 | 11 | 90 | 6 | 5 | 115 |
| Left little | 123–133 | 242 | 12 | 115 | 18 | 11 | 81 | 4 | 3 | 130 |
| Right little | 134–147 | 330 | 24 | 148 | 39 | 36 | 80 | 5 | 5 | 143 |
| Finding home again | 148–171 | 584 | 29 | 256 | 110 | 37 | 184 | 20 | 4 | 150 |
| The first pair | 172–180 | 223 | 10 | 102 | 16 | 4 | 93 | 4 | 1 | 174 |
| Keep the ending | 181–190 | 255 | 9 | 99 | 12 | 5 | 83 | 4 | 2 | 184 |
| Change direction | 191–201 | 265 | 10 | 114 | 20 | 9 | 79 | 6 | 2 | 191 |
| Lift and repeat | 202–212 | 275 | 12 | 132 | 19 | 7 | 99 | 10 | 4 | 202 |
| From words to a line | 213–225 | 275 | 15 | 152 | 25 | 9 | 127 | 9 | 3 | 213 |
| The missing hat | 226–255 | 746 | 21 | 386 | 88 | 42 | 262 | 23 | 8 | 228 |
| Keep the last two letters | 256–278 | 556 | 22 | 267 | 85 | 17 | 196 | 19 | 3 | 256 |
| A fish at home | 279–310 | 766 | 23 | 434 | 127 | 25 | 352 | 65 | 44 | 280 |
| A very fast plate | 311–340 | 796 | 24 | 452 | 158 | 53 | 347 | 38 | 17 | 312 |
| Left hand rolls | 341–367 | 801 | 30 | 394 | 157 | 6 | 290 | 35 | 6 | 343 |
| Right hand rolls | 368–394 | 823 | 30 | 402 | 158 | 13 | 360 | 83 | 53 | 369 |
| Change hands | 395–414 | 537 | 30 | 249 | 133 | 31 | 186 | 26 | 0 | 398 |
| Small words in a pocket | 415–443 | 808 | 21 | 437 | 118 | 18 | 366 | 37 | 10 | 416 |
| Frequent patterns | 444–467 | 667 | 23 | 365 | 122 | 25 | 324 | 59 | 18 | 444 |
| The lost and found | 468–502 | 1158 | 22 | 667 | 139 | 21 | 548 | 40 | 8 | 468 |
| The clever bell | 503–530 | 929 | 25 | 577 | 169 | 19 | 539 | 111 | 64 | 503 |
| Right Shift only | 531–540 | 222 | 10 | 72 | 12 | 4 | 46 | 4 | 0 | 540 |
| Left Shift only | 541–550 | 224 | 7 | 74 | 7 | 3 | 54 | 1 | 0 | 545 |
| Capital letters | 551–586 | 778 | 55 | 356 | 174 | 128 | 153 | 17 | 5 | 551 |
| Lowercase starts | 587–607 | 627 | 22 | 332 | 125 | 19 | 290 | 14 | 0 | 587 |
| A letter arrives | 608–644 | 1196 | 52 | 657 | 176 | 6 | 549 | 37 | 8 | 608 |
| Paper trails | 645–678 | 1051 | 51 | 613 | 163 | 3 | 606 | 97 | 42 | 645 |
| Lowercase and stops | 679–693 | 404 | 20 | 235 | 71 | 18 | 187 | 24 | 6 | 679 |
| One mark at a time | 694–716 | 601 | 40 | 306 | 86 | 6 | 251 | 21 | 4 | 695 |
| Pauses and stops | 717–735 | 501 | 36 | 290 | 131 | 26 | 256 | 60 | 24 | 717 |
| A picnic in the rain | 736–762 | 796 | 25 | 447 | 161 | 77 | 336 | 25 | 1 | 737 |
| Two digits at a time | 763–793 | 1006 | 35 | 477 | 156 | 21 | 244 | 20 | 1 | 772 |
| The number row | 794–827 | 978 | 40 | 492 | 190 | 45 | 416 | 121 | 104 | 799 |
| Prices in small steps | 828–845 | 444 | 20 | 210 | 48 | 21 | 132 | 16 | 7 | 829 |
| The night shop | 846–872 | 722 | 33 | 387 | 128 | 39 | 319 | 35 | 16 | 848 |
| The fruit shop | 873–901 | 949 | 29 | 518 | 88 | 4 | 444 | 66 | 40 | 875 |
| Small changes in lowercase | 902–917 | 369 | 19 | 167 | 30 | 1 | 160 | 14 | 2 | 903 |
| Numbers and signs | 918–945 | 661 | 30 | 393 | 92 | 44 | 244 | 19 | 12 | 923 |
| Read a price again | 946–963 | 465 | 34 | 269 | 92 | 7 | 224 | 30 | 4 | 946 |
| The last train | 964–992 | 835 | 27 | 508 | 108 | 1 | 506 | 68 | 33 | 965 |
| Open and close | 993–1009 | 462 | 29 | 253 | 84 | 40 | 170 | 12 | 0 | 996 |
| Short paths | 1010–1042 | 1075 | 30 | 580 | 134 | 28 | 391 | 22 | 3 | 1011 |
| A very slow reply | 1043–1070 | 954 | 25 | 568 | 165 | 0 | 565 | 128 | 70 | 1044 |
| Less familiar signs | 1071–1101 | 726 | 48 | 333 | 72 | 50 | 138 | 9 | 2 | 1078 |
| Symbols in context | 1102–1135 | 836 | 63 | 414 | 145 | 29 | 374 | 36 | 28 | 1110 |
| Two consonants together | 1136–1157 | 709 | 18 | 361 | 126 | 59 | 216 | 3 | 0 | 1141 |
| The kitchen band | 1158–1189 | 1077 | 26 | 585 | 145 | 0 | 530 | 21 | 1 | 1162 |
| An upside down party | 1190–1211 | 742 | 23 | 482 | 145 | 0 | 478 | 117 | 80 | 1190 |
| Same-finger reaches | 1212–1236 | 614 | 23 | 307 | 69 | 4 | 293 | 21 | 0 | 1214 |
| Night shift | 1237–1261 | 671 | 25 | 376 | 67 | 0 | 371 | 34 | 3 | 1237 |
| Uncommon neighbours | 1262–1289 | 715 | 27 | 391 | 117 | 3 | 380 | 34 | 0 | 1264 |
| A tiny circus | 1290–1314 | 780 | 26 | 455 | 129 | 47 | 347 | 28 | 1 | 1290 |
| The tiny horse | 1315–1340 | 804 | 24 | 462 | 130 | 4 | 409 | 23 | 0 | 1316 |
| Direction and repeats | 1341–1366 | 742 | 24 | 390 | 144 | 1 | 382 | 84 | 59 | 1343 |
| Library rules | 1367–1384 | 538 | 20 | 358 | 69 | 10 | 344 | 34 | 1 | 1367 |
| A familiar line | 1385–1399 | 368 | 25 | 205 | 63 | 25 | 127 | 17 | 10 | 1385 |
| The midnight market | 1400–1414 | 555 | 28 | 332 | 140 | 61 | 181 | 32 | 21 | 1400 |
| A fresh message | 1415–1430 | 470 | 42 | 256 | 98 | 37 | 161 | 31 | 9 | 1415 |
| A short paragraph | 1431–1448 | 706 | 41 | 422 | 154 | 33 | 317 | 56 | 19 | 1431 |
| A parade on wheels | 1449–1464 | 646 | 29 | 404 | 154 | 26 | 327 | 73 | 28 | 1449 |
| A shoe in the fridge | 1465–1470 | 384 | 23 | 226 | 124 | 9 | 193 | 69 | 7 | 1465 |
| The first ferry | 1471–1476 | 371 | 31 | 227 | 122 | 14 | 198 | 70 | 7 | 1471 |
| Seventeen flower pots | 1477–1482 | 672 | 25 | 412 | 170 | 19 | 354 | 91 | 11 | 1477 |
| A postcard from Lisbon | 1483–1488 | 648 | 38 | 398 | 179 | 25 | 341 | 98 | 9 | 1483 |
| The piano next door | 1489–1494 | 1145 | 25 | 683 | 194 | 8 | 639 | 125 | 17 | 1489 |
| The red scarf | 1495–1500 | 1310 | 43 | 796 | 231 | 28 | 723 | 135 | 16 | 1495 |
| Letters A to G | 1501–1521 | 938 | 20 | 567 | 189 | 0 | 567 | 27 | 0 | 1502 |
| Letters H to M | 1522–1539 | 804 | 19 | 486 | 162 | 0 | 486 | 10 | 0 | 1523 |
| Letters N to T | 1540–1560 | 868 | 19 | 525 | 175 | 0 | 525 | 8 | 0 | 1540 |
| Letters U to Z | 1561–1578 | 744 | 18 | 450 | 150 | 0 | 450 | 0 | 0 | – |
| Digits 0 to 4 | 1579–1588 | 275 | 10 | 165 | 55 | 0 | 165 | 0 | 0 | – |
| Digits 5 to 9 | 1589–1598 | 225 | 9 | 135 | 45 | 0 | 135 | 0 | 0 | – |

## QWERTZ (DE)

| Chapter | Slots | Typed | Keys | Moves | Pairs | New | Prior 3 | Compare | First | From |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home row | 1–32 | 707 | 10 | 293 | 49 | 49 | 111 | 9 | 9 | 22 |
| Reach and return | 33–99 | 1502 | 22 | 717 | 104 | 78 | 525 | 37 | 28 | 37 |
| Outer fingers | 100–171 | 1655 | 30 | 759 | 155 | 100 | 519 | 29 | 24 | 107 |
| Lowercase practice | 172–340 | 4351 | 26 | 2368 | 281 | 176 | 1876 | 110 | 89 | 174 |
| Combine fingers | 341–443 | 2972 | 31 | 1511 | 285 | 58 | 1258 | 118 | 60 | 343 |
| Everyday typing | 444–762 | 9134 | 66 | 5029 | 643 | 392 | 4087 | 272 | 184 | 444 |
| Numbers and prices | 763–992 | 6512 | 53 | 3548 | 439 | 189 | 2828 | 280 | 213 | 772 |
| Symbols and paths | 993–1211 | 6522 | 60 | 3521 | 435 | 215 | 2835 | 269 | 189 | 995 |
| Tricky sequences | 1212–1384 | 4765 | 32 | 2706 | 313 | 71 | 2480 | 156 | 66 | 1212 |
| Messages and stories | 1385–1464 | 2840 | 61 | 1772 | 307 | 204 | 1258 | 79 | 73 | 1385 |
| Text passages | 1465–1500 | 4799 | 51 | 3207 | 403 | 136 | 2822 | 153 | 80 | 1465 |
| Letter and digit pairs | 1501–1598 | 3854 | 36 | 2328 | 776 | 0 | 2328 | 45 | 0 | 1501 |
| Main route | 1–1500 | 45759 | 92 | 25431 | 1668 | 1668 | 20599 | 1015 | 1015 | 22 |
| All chapters | 1–1598 | 49613 | 92 | 27759 | 1668 | 1668 | 22927 | 1015 | 1015 | 22 |

| Lesson | Slots | Typed | Keys | Moves | Pairs | New | Prior 3 | Compare | First | From |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Find the anchors | 1–9 | 198 | 2 | 71 | 6 | 6 | 38 | 0 | 0 | – |
| Home row words | 10–32 | 509 | 10 | 222 | 45 | 43 | 73 | 9 | 9 | 22 |
| Reach and return | 33–44 | 287 | 18 | 141 | 43 | 25 | 79 | 11 | 2 | 37 |
| Left index | 45–60 | 349 | 18 | 165 | 37 | 15 | 131 | 18 | 9 | 46 |
| Right index | 61–76 | 355 | 17 | 169 | 37 | 17 | 131 | 19 | 10 | 62 |
| Left middle | 77–87 | 242 | 10 | 115 | 21 | 9 | 85 | 4 | 3 | 78 |
| Right middle | 88–99 | 269 | 17 | 127 | 32 | 12 | 99 | 4 | 4 | 89 |
| Left ring | 100–110 | 237 | 10 | 114 | 17 | 13 | 78 | 3 | 3 | 107 |
| Right ring | 111–122 | 263 | 19 | 121 | 24 | 9 | 89 | 7 | 6 | 119 |
| Left little | 123–133 | 238 | 12 | 115 | 18 | 12 | 78 | 4 | 4 | 130 |
| Right little | 134–147 | 326 | 23 | 146 | 35 | 29 | 80 | 6 | 5 | 138 |
| Finding home again | 148–171 | 591 | 28 | 263 | 111 | 37 | 194 | 23 | 6 | 150 |
| The first pair | 172–180 | 222 | 13 | 101 | 15 | 4 | 81 | 4 | 2 | 174 |
| Keep the ending | 181–190 | 260 | 14 | 108 | 18 | 6 | 80 | 5 | 2 | 181 |
| Change direction | 191–201 | 267 | 13 | 116 | 22 | 4 | 90 | 6 | 2 | 191 |
| Lift and repeat | 202–212 | 269 | 12 | 130 | 16 | 3 | 122 | 8 | 3 | 202 |
| From words to a line | 213–225 | 269 | 19 | 148 | 41 | 20 | 107 | 9 | 1 | 213 |
| The missing hat | 226–255 | 785 | 22 | 435 | 103 | 38 | 317 | 29 | 17 | 226 |
| Keep the last two letters | 256–278 | 578 | 21 | 289 | 95 | 14 | 233 | 30 | 8 | 256 |
| A fish at home | 279–310 | 836 | 24 | 510 | 132 | 22 | 436 | 70 | 34 | 279 |
| A very fast plate | 311–340 | 865 | 22 | 531 | 179 | 65 | 410 | 52 | 20 | 312 |
| Left hand rolls | 341–367 | 803 | 29 | 396 | 145 | 6 | 292 | 43 | 3 | 343 |
| Right hand rolls | 368–394 | 816 | 30 | 399 | 140 | 9 | 365 | 84 | 45 | 369 |
| Change hands | 395–414 | 542 | 30 | 254 | 139 | 25 | 196 | 24 | 1 | 395 |
| Small words in a pocket | 415–443 | 811 | 22 | 462 | 114 | 18 | 405 | 39 | 11 | 416 |
| Frequent patterns | 444–467 | 658 | 22 | 362 | 129 | 28 | 318 | 56 | 12 | 444 |
| The lost and found | 468–502 | 1135 | 24 | 638 | 140 | 25 | 506 | 43 | 9 | 468 |
| The clever bell | 503–530 | 858 | 24 | 526 | 165 | 19 | 490 | 107 | 64 | 503 |
| Right Shift only | 531–540 | 220 | 8 | 70 | 10 | 3 | 50 | 3 | 0 | 540 |
| Left Shift only | 541–550 | 224 | 6 | 74 | 7 | 3 | 54 | 3 | 0 | 545 |
| Capital letters | 551–586 | 832 | 61 | 404 | 206 | 143 | 178 | 18 | 4 | 551 |
| Lowercase starts | 587–607 | 614 | 22 | 321 | 111 | 37 | 259 | 16 | 0 | 587 |
| A letter arrives | 608–644 | 1217 | 51 | 690 | 187 | 8 | 552 | 41 | 10 | 608 |
| Paper trails | 645–678 | 1066 | 54 | 630 | 184 | 5 | 608 | 104 | 50 | 645 |
| Lowercase and stops | 679–693 | 410 | 19 | 241 | 68 | 21 | 196 | 21 | 3 | 679 |
| One mark at a time | 694–716 | 612 | 41 | 321 | 88 | 8 | 260 | 19 | 3 | 695 |
| Pauses and stops | 717–735 | 506 | 40 | 295 | 137 | 26 | 258 | 63 | 28 | 717 |
| A picnic in the rain | 736–762 | 782 | 24 | 457 | 165 | 66 | 358 | 22 | 1 | 739 |
| Two digits at a time | 763–793 | 1002 | 34 | 475 | 153 | 22 | 258 | 20 | 1 | 772 |
| The number row | 794–827 | 979 | 39 | 495 | 187 | 44 | 423 | 124 | 99 | 799 |
| Prices in small steps | 828–845 | 442 | 20 | 208 | 47 | 21 | 130 | 17 | 7 | 829 |
| The night shop | 846–872 | 787 | 34 | 484 | 153 | 41 | 416 | 41 | 16 | 848 |
| The fruit shop | 873–901 | 977 | 33 | 550 | 111 | 6 | 467 | 77 | 44 | 873 |
| Small changes in lowercase | 902–917 | 371 | 16 | 177 | 34 | 3 | 172 | 12 | 0 | 909 |
| Numbers and signs | 918–945 | 667 | 29 | 399 | 95 | 44 | 250 | 24 | 12 | 923 |
| Read a price again | 946–963 | 468 | 34 | 274 | 96 | 5 | 229 | 29 | 2 | 946 |
| The last train | 964–992 | 819 | 29 | 486 | 112 | 3 | 483 | 61 | 32 | 964 |
| Open and close | 993–1009 | 463 | 22 | 264 | 80 | 32 | 206 | 19 | 3 | 995 |
| Short paths | 1010–1042 | 1075 | 27 | 580 | 126 | 33 | 393 | 23 | 4 | 1010 |
| A very slow reply | 1043–1070 | 972 | 24 | 590 | 148 | 0 | 586 | 122 | 72 | 1043 |
| Less familiar signs | 1071–1101 | 711 | 42 | 310 | 72 | 53 | 135 | 6 | 2 | 1078 |
| Symbols in context | 1102–1135 | 836 | 50 | 414 | 124 | 24 | 383 | 38 | 27 | 1110 |
| Two consonants together | 1136–1157 | 709 | 23 | 363 | 128 | 68 | 205 | 4 | 0 | 1139 |
| The kitchen band | 1158–1189 | 1089 | 28 | 619 | 152 | 1 | 556 | 19 | 1 | 1158 |
| An upside down party | 1190–1211 | 667 | 26 | 381 | 146 | 4 | 371 | 119 | 80 | 1190 |
| Same-finger reaches | 1212–1236 | 587 | 27 | 276 | 70 | 10 | 244 | 14 | 0 | 1212 |
| Night shift | 1237–1261 | 646 | 26 | 363 | 76 | 0 | 355 | 24 | 3 | 1241 |
| Uncommon neighbours | 1262–1289 | 696 | 29 | 380 | 107 | 2 | 370 | 29 | 0 | 1265 |
| A tiny circus | 1290–1314 | 770 | 25 | 461 | 135 | 44 | 357 | 26 | 1 | 1290 |
| The tiny horse | 1315–1340 | 796 | 26 | 476 | 125 | 5 | 423 | 33 | 1 | 1315 |
| Direction and repeats | 1341–1366 | 740 | 25 | 388 | 129 | 2 | 385 | 83 | 61 | 1345 |
| Library rules | 1367–1384 | 530 | 20 | 362 | 68 | 8 | 346 | 33 | 0 | 1367 |
| A familiar line | 1385–1399 | 351 | 20 | 200 | 54 | 22 | 143 | 14 | 10 | 1385 |
| The midnight market | 1400–1414 | 637 | 32 | 426 | 153 | 68 | 254 | 33 | 18 | 1400 |
| A fresh message | 1415–1430 | 467 | 47 | 263 | 99 | 34 | 182 | 36 | 12 | 1415 |
| A short paragraph | 1431–1448 | 717 | 49 | 443 | 148 | 41 | 333 | 56 | 17 | 1431 |
| A parade on wheels | 1449–1464 | 668 | 37 | 440 | 167 | 39 | 346 | 67 | 16 | 1449 |
| A shoe in the fridge | 1465–1470 | 419 | 25 | 277 | 129 | 11 | 239 | 63 | 8 | 1465 |
| The first ferry | 1471–1476 | 406 | 37 | 270 | 145 | 18 | 217 | 70 | 7 | 1471 |
| Seventeen flower pots | 1477–1482 | 691 | 27 | 473 | 184 | 18 | 411 | 92 | 17 | 1477 |
| A postcard from Lisbon | 1483–1488 | 709 | 45 | 471 | 209 | 28 | 396 | 95 | 7 | 1483 |
| The piano next door | 1489–1494 | 1225 | 29 | 825 | 216 | 30 | 759 | 120 | 16 | 1489 |
| The red scarf | 1495–1500 | 1349 | 51 | 891 | 263 | 31 | 800 | 141 | 25 | 1495 |
| Letters A to G | 1501–1521 | 938 | 20 | 567 | 189 | 0 | 567 | 34 | 0 | 1501 |
| Letters H to M | 1522–1539 | 804 | 19 | 486 | 162 | 0 | 486 | 5 | 0 | 1522 |
| Letters N to T | 1540–1560 | 868 | 19 | 525 | 175 | 0 | 525 | 6 | 0 | 1551 |
| Letters U to Z | 1561–1578 | 744 | 18 | 450 | 150 | 0 | 450 | 0 | 0 | – |
| Digits 0 to 4 | 1579–1588 | 275 | 10 | 165 | 55 | 0 | 165 | 0 | 0 | – |
| Digits 5 to 9 | 1589–1598 | 225 | 9 | 135 | 45 | 0 | 135 | 0 | 0 | – |
