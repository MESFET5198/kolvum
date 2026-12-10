# Test results and limitations

**[English](#english) | [中文](#中文)**

Our own tests: one probe prototype, specific filaments, one printer. They show what the method can do, not a
guarantee for every setup. Swatch colours on screen are approximate.

---

## English

### 1. Accurate on a reference card
![24-patch colour card: reference vs probe](images/cc24-probe-vs-reference.png)
Top: card reference. Bottom: probe. Mean ΔE2000 **1.52**; 17 of 24 patches within 2. Re-seating the probe four
times on the same patch changes the reading by at most **0.3**.

### 2. Probe data predicts real prints
![Computed from the printed layers vs the real print](images/straw-hat-model-vs-print.png)
Colours computed from each print's actual layers with probe data match the real prints to a mean ΔE2000 of
**3.4**, for the photo-calibrated print too. Prints: see the [README](../README.md#probe-vs-photo-calibration).

### 3. One strip per filament is enough
![0.04 mm data predicts 0.08 mm layers](images/layer-height.png)
Data from the 0.04 mm strip predicts 0.08 mm layers as well as the 0.08 mm strip does.

### 4. Fluorescent filaments (experimental)
![Fluorescent yellow filaments](images/yellow-fluorescence.png)
Some yellows emit up to 40–60 % of what they seem to reflect. The control PLA emits almost nothing.

![Magenta with and without emission](images/magenta-fluorescence.png)
Separating the emission brings thin magenta from ΔE2000 2.79 to **1.27**. Not used by the standard Lumina export yet.

### Limitations: accurate data is not everything

**Your filaments decide the colours you can get.**
![Gamut limit: original, previews and prints](images/gamut-rose.jpg)
Yellow, magenta, blue and white cannot make a dark green-black. With probe data the preview shows that honestly
before you print, so you can change filaments instead of wasting a print.

**Saturated blue and red are the hardest.**
![Saturated blue and red: real vs predicted](images/blue-red-limits.png)
Layer stacking works per RGB channel and cannot reach very saturated blues; red prints slightly more vivid than
predicted. Expect the largest errors here.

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
屏幕上的色块颜色仅供参考。图见上方英文部分，编号相同。

1. **标准色卡准确：** 24 色卡平均 ΔE2000 **1.52**，17 格在 2 以内；同一格重放探头测 4 次，差不超过 **0.3**。
2. **探头数据能预测实物：** 按两块板实际的叠层用探头数据计算颜色，与实物平均差 **3.4**，拍照校准那块也一样。
3. **每种耗材打一条梯度条就够：** 0.04 mm 梯度条的数据预测 0.08 mm 层，和 0.08 mm 自己的数据一样准。
4. **荧光耗材（实验性）：** 有的黄色耗材，看起来的“反射”里有四到六成是自己发出的光；对照 PLA 几乎没有。
   把荧光分开后，薄层品红从 2.79 降到 **1.27**。标准 Lumina 导出暂未使用。

### 局限：数据准不等于一切
- **耗材组合决定能打出的颜色。** 黄、品红、蓝、白调不出深绿黑。用探头数据，预览会在打印前如实显示这一点，可以先换耗材，不必白打。
- **高饱和的蓝和红最难。** 叠色按 RGB 通道计算，到不了很饱和的蓝；红色打出来比预测略艳。
- **以实物为准，不以预览为准。** 切片预览画得比实际打出来的亮。
- **其他影响：** 打印参数（层高、流量、首层，梯度条要按平时的参数打）、耗材批次和受潮（每卷都测）、观察光线（颜色按日光 D65 计算），以及荧光耗材会随光线变化。

### 免责声明
Kolvum 是独立项目，与 Lumina Layer Studio、Snapmaker、Spoolman、Klipper 无隶属或背书关系，名称归各自所有者。
结果来自我们自己的测试，你的结果可能不同。软件按原样提供，不附带担保（[LICENSE](../LICENSE)）。
