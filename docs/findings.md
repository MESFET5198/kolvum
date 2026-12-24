# Test results and limitations

**[English](#english) | [中文](#中文)**

Our own tests: one probe prototype, specific filaments, one printer. They show what the method can do, not a
guarantee for every setup. Swatch colours on screen are approximate.

---

## English

### 1. Same filaments, two sets of material data
![Probe data vs photo calibration, printed](images/two-parameter-sets.png)
We printed three images with the same yellow, red, blue and white filaments (all non-fluorescent), once with
photo-calibrated material data and once with probe data. In all three, the photo data pushed the print red
and warm: hair came out red-brown or red-orange, the sea and railings turned green-grey. The probe data did not.

### 2. Probe data predicts real prints
![Computed from the printed layers vs the real print](images/straw-hat-model-vs-print.png)
We read which layers were actually printed at each point (from the G-code) and computed the colour with probe
data. It matches **both** boards, the photo-calibrated one too: mean ΔE2000 **3.4 / 3.4** for the straw-hat
image and **4.5 / 4.8** for the orange-hair image. So the probe data describes the filaments as they really are,
and the computed colour comes close to what you get, though not exactly. Prints: see the [README](../README.md#probe-vs-photo-calibration).

### 3. Repeatable
![Same card measured again after 10 hours and 2 days](images/repeatability.png)
The same printed card, measured again 10 hours and 2 days later, with the probe placed on the card again each
time: median ΔE2000 0.3, range 0.06–0.75 over 18 values (below about 1 is hard to see side by side). Room light
does not reach the sensor.

### 4. One strip per filament is enough
![0.04 mm data predicts 0.08 mm layers](images/layer-height.png)
Data from the 0.04 mm strip predicts 0.08 mm layers as well as the 0.08 mm strip does.

### 5. Fluorescent filaments (testing, coming soon)
![Fluorescent yellow filaments](images/yellow-fluorescence.png)
Many yellows and magentas turn part of the light they absorb into light of another colour. Layer-stacking tools
assume filaments only reflect, so their data comes out wrong. In some yellow PETGs, 40–60 % of what seems to be
reflected is emitted; two layers on white read brighter than a perfect white. The control PLA emits almost nothing.

![Magenta with and without emission](images/magenta-fluorescence.png)
Handling the emission separately brings thin magenta on white from ΔE2000 2.79 to **1.27**. This is still being
tested and is not in the released firmware yet.

### Limitations: accurate data is not everything

**Your filaments decide the colours you can get.**
![Gamut limit: original, previews and prints](images/gamut-rose.jpg)
Without black, no set of four colours reaches the darkest tones. Probe data renders them as a cool deep blue,
photo data as a warm red-brown; neither is the original. With accurate data the preview shows the limit before
you print (above: the dark green-black leaves cannot be made), so you can change filaments instead of wasting a print.

**Saturated blue and red are the hardest.**
![Saturated blue and red: real vs predicted](images/blue-red-limits.png)
Layer stacking cannot reach very saturated blues. Thin red prints slightly more vivid than computed, and light
areas such as the straw hat lean a little pink. We are still working on these.

**Judge the print, not the preview.**
![Slicer preview vs computed vs real print](images/preview-vs-print.png)
The slicer preview is drawn brighter than what gets printed.

**Also matters:** printer settings (layer height, flow, first layer; print the strips the way you print),
filament batch and moisture (measure each spool), viewing light (colours are computed for daylight, D65), and
fluorescent filaments, which change with the light they are seen in.

### Disclaimer
Kolvum is an independent project, not affiliated with or endorsed by Lumina Layer Studio, Snapmaker, Spoolman
or Klipper. Names belong to their owners. Results are from our own tests and yours may differ. The software is
provided as is, without warranty ([LICENSE](../LICENSE)).

---

## 中文

以下来自我们自己的测试：一台探头样机、特定耗材、一台打印机。它们说明方法能做到什么，不保证所有条件下都一样。
屏幕上的色块颜色仅供参考。

### 1. 同一组耗材，两套材料数据
![两套参数打出来的颜色](images/two-parameter-sets.png)
同一套黄、红、蓝、白耗材（特意选了都不带荧光的），分别用拍照校准和探头测出的数据打了三张图。
**拍照数据三次都往红、往暖的方向偏**：头发跑成红棕或红橙，海浪和栏杆发绿发灰。探头数据没有这个问题。

### 2. 探头数据能提前算出打印结果
![按实际叠层计算 vs 实物](images/straw-hat-model-vs-print.png)
从 G-code 读出每个点实际叠了哪几层，用探头数据算出应该是什么颜色，再和实物比。**两块板都算得准**，包括拍照版那块：
草帽少女平均 ΔE2000 **3.4 / 3.4**，橙发女孩 **4.5 / 4.8**。问题出在拍照得到的数据上；用探头数据，算出来的颜色和打出来的很接近，但不完全一样。

### 3. 稳定
![同一张卡隔 10 小时、隔两天重测](images/repeatability.png)
同一张打印卡，隔 10 小时、隔两天重新测量，每次重新放置探头：18 个差值的中位数 ΔE2000 0.3，范围 0.06–0.75（1 以下并排放也很难看出）。环境光进不来。

### 4. 每种耗材打一条梯度条就够
![0.04 mm 数据预测 0.08 mm 层](images/layer-height.png)
0.04 mm 梯度条的数据预测 0.08 mm 层，和 0.08 mm 自己的数据一样准。

### 5. 荧光耗材（测试中，近期完成）
![黄色耗材荧光](images/yellow-fluorescence.png)
很多黄色、品红耗材会把吸收的光变成别的颜色再发出来。叠色软件默认耗材只反射，碰到荧光耗材数据就会算错。
有的黄色 PETG，看起来的“反射”里有四到六成是自己发的光，两层打在白底上比理想白色还亮；对照 PLA 几乎没有。

![品红荧光](images/magenta-fluorescence.png)
把荧光单独处理后，白底上的薄层品红从 2.79 降到 **1.27**。这部分还在测试，当前发布的固件里还没有。

### 局限：数据准不等于一切
**耗材组合决定能打出的颜色。**
![色域限制：原图、预览和成品](images/gamut-rose.jpg)
没有黑色，四色耗材到不了最深的颜色。探头数据会把暗部处理成偏冷的深蓝，拍照数据是偏暖的红棕，都不是原图。
数据准确的好处是预览会在打印前如实显示这一点（上图：深绿近黑的叶子做不出来），可以先换耗材，不必白打。

**高饱和的蓝和红最难。**
![高饱和蓝和红](images/blue-red-limits.png)
叠色到不了很饱和的蓝；红色薄层打出来比计算的略艳，草帽这类浅色区域会稍微偏粉。这些还在继续改进。

**以实物为准，不以预览为准。**
![预览 vs 计算 vs 实物](images/preview-vs-print.png)
切片预览画得比实际打出来的亮。

**其他影响：** 打印参数（层高、流量、首层，梯度条要按平时的参数打）、耗材批次和受潮（每卷都测）、观察光线（颜色按日光 D65 计算），以及荧光耗材会随光线变化。

### 免责声明
Kolvum 是独立项目，与 Lumina Layer Studio、Snapmaker、Spoolman、Klipper 无隶属或背书关系，名称归各自所有者。
结果来自我们自己的测试，你的结果可能不同。软件按原样提供，不附带担保（[LICENSE](../LICENSE)）。
