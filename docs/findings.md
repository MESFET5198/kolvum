# Test results and limitations

**[English](#english) | [中文](#中文)**

All results below come from our own tests with a probe prototype, specific filaments and one printer. They show
what the method can do, not a guarantee for every filament or printer.

---

## English

### 1. Colour accuracy on a reference card
A 24-patch colour card measured with the probe. Top half of each patch: the card's reference value. Bottom half:
the probe reading. Each patch was computed without using that patch for calibration (leave-one-out), which is
closer to real use.

![24-patch colour card: reference vs probe](images/cc24-probe-vs-reference.png)

Mean ΔE2000 1.52; 17 of 24 patches within 2.0 (a difference most people cannot see side by side). The largest
error is the saturated cyan patch (4.4).

### 2. Repeatability
Lifting the probe and seating it again on the same patch, four times: readings agree within 0.3 ΔE2000. Room
light does not reach the sensor, so readings do not depend on where you measure.

### 3. Probe vs photo calibration
See the [README](../README.md#probe-vs-photo-calibration): same image, printer and filaments; only the material
data differs. The probe data predicts the colour of both prints, including the photo-calibrated one, to a mean
ΔE2000 of 3.4.

### 4. Which strip to print
Parameters measured on the 0.04 mm strip predict the 0.08 mm strip of the same filament as well as the 0.08 mm
strip's own parameters do (within 0.5 ΔE2000, tested on blue and magenta PLA). One strip per filament is enough:
the 0.04 mm strip for most filaments, the 0.08 mm strip for very translucent ones.

### 5. Fluorescent filaments (experimental)
Many yellow and magenta filaments do not only reflect light, they also absorb some and emit it again at another
colour. They look brighter, but layer-stacking software assumes a filament only reflects, so their parameters
come out wrong.

![Fluorescent yellow filaments: as read vs emission removed](images/yellow-fluorescence.png)

- In two yellow PETG filaments, 40–60 % of the reading in the strongest band is light the filament emits
  itself. One of them, two layers on white, reads 30 % brighter than a perfect white surface, which reflection
  alone cannot do.
- A yellow PLA used as a control shows almost none.
- With the experimental emission correction, thin magenta layers on white are predicted with a mean ΔE2000 of
  1.27 instead of 2.79.

Fluorescence measurement and correction are experimental. The standard Lumina export does not use them yet.

---

### Limitations
Accurate filament data is necessary for a good colour print, but it is not enough on its own.

- **Your filament set decides which colours are possible.** Yellow, magenta or red, blue and white cannot make
  a deep green-black, whatever the data. The benefit of accurate data is that the preview shows this honestly
  before you print, so you can change filaments instead of wasting a print.
- **Saturated blues and reds are hard for the stacking model.** Layer-stacking software models each colour
  channel separately, which cannot represent very saturated blues exactly. In our tests, deep blue areas stayed
  about 10 ΔE2000 off in every print, and red printed slightly more saturated than predicted. Expect the
  largest errors there.
- **Judge the print, not the preview.** The slicer preview is drawn brighter than the layer stacks it plans
  (whites lifted for display). Compare prints against the real result, or against the model of the actual
  stacks, not against how the preview looks on screen.
- **The printer matters.** Layer height, flow, first-layer thickness and the base colour all change the result.
  Print the strips on the same printer with the same settings you print with.
- **The filament matters.** Different batches of the "same" colour, and moist or faded filament, can differ.
  Measure each spool, or at least each batch.
- **Light matters.** Colours are computed for daylight (D65). Under warm indoor light a print looks different,
  like any coloured object.
- **Screens are approximate.** Colour swatches in these documents are shown on your screen, which is not
  calibrated to the print.
- **Fluorescent filaments** depend on the light they are seen in, and their correction is experimental.

### Disclaimer
Kolvum is an independent project, not affiliated with or endorsed by Lumina Layer Studio, Snapmaker, Spoolman
or Klipper. Product and brand names belong to their owners. Test results are from our own tests and yours may
differ. The software is provided as is, without warranty (see [LICENSE](../LICENSE)).

---

## 中文

以下结果都来自我们自己的测试：一台探头样机、特定的几种耗材和一台打印机。它们说明这个方法能做到什么，
不保证对每种耗材、每台打印机都一样。

### 1. 标准色卡上的颜色准确度
用探头测 24 色标准色卡（图见上方英文部分）。每格上半是色卡标准值，下半是探头读数。每个色块都在不使用它自己
做校准的情况下计算（留一法），更接近真实使用。

平均 ΔE2000 1.52，24 格中 17 格在 2.0 以内（并排放着大多数人也分辨不出）。误差最大的是高饱和青色（4.4）。

### 2. 重复性
同一色块把探头拿起再放好，连测 4 次，读数差在 0.3 ΔE2000 以内。环境光进不到传感器，在哪里测都一样。

### 3. 探头校准与拍照校准对比
见 [README](../README.md#探头校准与拍照校准对比)。同一张图、同一台打印机、同样的耗材，只有材料数据不同。
探头数据能把两块板（包括拍照校准那块）的颜色预测到平均 ΔE2000 3.4。

### 4. 打印哪种梯度条
在 0.04 mm 梯度条上测得的参数，预测同一耗材 0.08 mm 梯度条的效果，和 0.08 mm 自己的参数一样好
（差距在 0.5 ΔE2000 以内，在蓝色和品红 PLA 上验证）。每种耗材打一条就够：大多数耗材用 0.04 mm，
特别透的耗材用 0.08 mm。

### 5. 荧光耗材（实验性）
很多黄色、品红耗材不只是反射光，还会吸收一部分光再以别的颜色发出来。它们看起来更亮，但叠色软件默认耗材只反射、
不发光，所以参数会算错（图见上方英文部分）。

- 两卷黄色 PETG 在最强的波段，读数里有四到六成是耗材自己发出的光。其中一卷两层打在白底上，读数比理想白色表面还亮
  30%，单靠反射不可能做到。
- 作为对照的黄色 PLA 几乎没有荧光。
- 使用实验性的荧光修正后，白底上的薄层品红预测色差从平均 2.79 降到 1.27 ΔE2000。

荧光测量和修正目前是实验功能，标准的 Lumina 导出还没有使用它。

### 局限
耗材数据准确是打好彩色作品的前提，但光有它还不够。

- **耗材组合决定了能打出哪些颜色。** 黄、品红或红、蓝、白四色无论数据多准，都调不出深绿黑。数据准确的好处是：
  预览会在打印前如实告诉你这一点，你可以换耗材，而不是白打一张。
- **高饱和的蓝和红是叠色模型的难点。** 叠色软件按颜色通道分别计算，无法精确表示很饱和的蓝。我们的测试里，
  深蓝区域在所有作品上都差约 10 ΔE2000，红色打出来比预测略艳。误差最大的通常就在这些地方。
- **以实物为准，不以预览为准。** 切片预览为了显示效果，画得比它规划的叠层更亮（白色被提亮）。评价材料准不准，
  要拿实物比，或者拿实际叠层的计算结果比，而不是拿屏幕上的预览比。
- **打印机有影响。** 层高、流量、首层厚度和底色都会改变结果。梯度条请用平时打印的那台打印机、同样的参数打印。
- **耗材有影响。** “同一种颜色”的不同批次、受潮或褪色的耗材都可能不同。最好每卷测一次，至少每个批次测一次。
- **光线有影响。** 颜色按日光（D65）计算。暖色室内灯光下作品看起来会不一样，任何有颜色的物体都是如此。
- **屏幕显示只是近似。** 文档里的色块显示在你的屏幕上，而屏幕没有按打印件校准。
- **荧光耗材** 的颜色取决于观察时的光线，相关修正仍是实验功能。

### 免责声明
Kolvum 是独立项目，与 Lumina Layer Studio、Snapmaker、Spoolman、Klipper 没有隶属或背书关系。
产品和品牌名称归各自所有者。测试结果来自我们自己的测试，你的结果可能不同。软件按原样提供，不附带任何担保
（见 [LICENSE](../LICENSE)）。
