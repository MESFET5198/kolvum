# Kolvum Box S1 — Filament Optical Measurement Platform

**[English](#english) | [中文](#中文)**

**爱发电 / Support:** [给每一卷耗材建一份“光学档案”｜Kolvum Box 首批支持计划](https://ifdian.net/a/KolvumBox)

**开发进展 / Progress:** [docs/progress.md](docs/progress.md)（按时间记录的测试结果与问题，中文）

![Original image, probe-calibrated print and photo-calibrated print](docs/images/straw-hat-comparison.jpg)

---

## English

Kolvum is an optical measurement platform for 3D-printing filament; Kolvum Box S1 is its probe. The probe measures a printed thickness
ladder under its own controlled light and turns the readings into the filament's real colour and transparency,
ready for slicers and colour-mixing tools. No photos, no guessing at white balance.

This repository holds the device protocol, the web interface, the Lumina Studio plugin, the printer and
inventory integrations and the export formats. Use it to read data from the probe, connect your own tools, or
see exactly what the probe writes to your printer and to Spoolman.

### Integrations
| Tool | What it does |
|---|---|
| [Lumina Studio](https://github.com/lumina-layer-studio/Lumina-Layers) | Creative Workshop plugin: connects to the probe over USB or Wi-Fi and imports measured materials straight into the library. You can also download a material ZIP and import it by hand |
| [Spoolman](https://github.com/Donkie/Spoolman) | Writes the filament colour and optical profile (extra fields) and matches spools by RFID |
| Klipper / Moonraker (Snapmaker U1) | Reads the filament channels and stores optical profiles in the Moonraker database. Write and read-back verified on a physical U1; filing by spool RFID is not yet verified on hardware |

![Measuring: one patch at a time, each turns its colour when done](docs/images/webui-measure.png)
![Result: download the Lumina material](docs/images/webui-result.png)
No app to install: open the probe's page on a phone or computer. It walks you through each patch and sends the
result to Lumina, the printer or Spoolman.

In testing: fluorescent filaments (coming soon).

### Probe vs photo calibration
Same image, printer, filaments (yellow, red, blue, white PLA) and 0.08 mm layers. Only the material data differs.
Both prints shot in RAW with a colour card and corrected the same way.

![Hair close-up: original, probe, photo](docs/images/straw-hat-hair.jpg)
Photo data: red-brown hair with orange strands, green-tinted sea and railings. Probe data: darker hair, closer to
the original. Both slicer previews looked almost the same.

![Same filaments, two sets of material data](docs/images/two-parameter-sets.png)
Three images printed so far; the photo data pushed all three red and warm.

![Computed from the printed layers vs the real print](docs/images/straw-hat-model-vs-print.png)
Colours computed from each print's real layers (from the G-code) with probe data match **both** prints to a mean
ΔE2000 of 3.4 (4.5 / 4.8 on the orange-hair image): close, not exact. The probe data describes the filaments as they really are.

### Test results and limitations
![Gamut limit: original, previews and prints](docs/images/gamut-rose.jpg)
Accurate data shows honestly what your filaments can and cannot print.

![Same card measured again after 10 hours and 2 days](docs/images/repeatability.png)
More results (repeatability, layer height, fluorescent filaments) and the limits of the method, mostly as pictures:
**[docs/findings.md](docs/findings.md)**.

### Contents
| Path | Contents |
|---|---|
| `docs/protocol.md` | Device HTTP API, USB serial bridge, raw session format |
| `docs/export-formats.md` | Lumina material bundle, optical profile JSON, Spoolman / Moonraker fields |
| `docs/user-guide.md` | Measuring a filament |
| `docs/findings.md` | Test results, limitations and disclaimer |
| `webui/` | The web interface served by the probe |
| `lumina-plugin/` | Lumina Studio Creative Workshop plugin |
| `firmware/integrations/` | Firmware code that talks to Moonraker and Spoolman |
| `cards/strip/` | Printable gradient strips (0.04 / 0.08 mm layers) |
| `tools/` | WebUI mock (simulated probe; needs the colour model files from your probe) and tests |

The probe firmware is closed source and not in this repository; it comes installed on the probe.

### Quick start
```sh
node tools/webui_mock.mjs            # WebUI against a simulated probe (needs webui/core/ files): http://localhost:8765/
python -m pytest tools lumina-plugin/tests -q
node tools/test_u1_integration.mjs
```
The mock serves the WebUI's colour model files from `webui/core/`. They come with the probe firmware and are not in this repository: download them from your own probe first (see `webui/core/README.md`).

### License
- Software: [GPL-3.0-or-later](LICENSE)
- Documentation and strip models (`docs/`, `cards/`): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- The "Kolvum" name and logos (`brand/`) are not covered by these licenses; see [TRADEMARKS.md](TRADEMARKS.md)

---

## 中文

Kolvum 是一个面向 3D 打印耗材的光学测量平台，Kolvum Box S1 是它的探头。探头在自带的受控光源下测量打印出来的梯度条，
得出每种耗材真实的颜色和透光参数，直接交给切片和配色软件使用。不用拍照，也不用猜白平衡。

这个仓库包含设备通信协议、网页界面、Lumina Studio 插件、打印机与库存系统联动，以及导出格式。
你可以用它读取探头数据、接入自己的工具，或者查看探头向打印机和 Spoolman 写入了什么。

### 软件集成
| 工具 | 支持内容 |
|---|---|
| [Lumina Studio](https://github.com/lumina-layer-studio/Lumina-Layers) | 创意工坊插件，通过 USB 或 Wi-Fi 连接探头，测完直接导入材料库；也可以下载材料 ZIP 手动导入 |
| [Spoolman](https://github.com/Donkie/Spoolman) | 写入耗材颜色和光学参数（extra 字段），按 RFID 匹配料盘 |
| Klipper / Moonraker（Snapmaker U1） | 读取料盘通道，把光学参数写进 Moonraker 数据库。已在真机 U1 上验证写入和读回；按料盘 RFID 归档还没在真机上验证 |

![测量页：按提示一格一格测，每格完成会变色](docs/images/webui-measure.png)
![结果页：直接下载 Lumina 材料包](docs/images/webui-result.png)
不用装软件，手机或电脑打开探头的网页就能用。网页一步一步告诉你测哪一格，测完发送到 Lumina、打印机或 Spoolman。

测试中：荧光耗材（近期完成）。

### 探头校准与拍照校准对比
同一张图、同一台打印机、同样的耗材（黄、红、蓝、白 PLA）和 0.08 mm 层高，只有材料数据不同。两块成品都用 RAW 加色卡拍摄、同样校色。

![头发特写：原图、探头、拍照](docs/images/straw-hat-hair.jpg)
![两套参数打出来的颜色](docs/images/two-parameter-sets.png)

- 目前打了三张图，拍照数据三次都往红、往暖的方向偏。
- 拍照数据：头发偏红棕、夹着橙色发丝，海面和栏杆发绿。探头数据：头发更深，更接近原图。两版切片预览几乎一样。
- 按 G-code 里的实际叠层用探头数据计算颜色，与**两块**实物的平均差都是 ΔE2000 3.4（橙发女孩那张是 4.5 / 4.8），接近但不完全一样。探头数据如实描述了这些耗材。

### 测试结果与局限
![按实际叠层计算 vs 实物](docs/images/straw-hat-model-vs-print.png)
![色域限制：原图、预览和成品](docs/images/gamut-rose.jpg)
数据准确，预览就能如实告诉你这组耗材打得出什么、打不出什么。

![同一张卡隔 10 小时、隔两天重测](docs/images/repeatability.png)
更多结果（重复性、层高、荧光耗材）和方法的局限，大部分用图说明：**[docs/findings.md](docs/findings.md#中文)**。

### 许可证
- 软件：[GPL-3.0-or-later](LICENSE)
- 文档和梯度条模型（`docs/`、`cards/`）：[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- “Kolvum” 名称和标志（`brand/`）不在上述许可范围内，见 [TRADEMARKS.md](TRADEMARKS.md)
