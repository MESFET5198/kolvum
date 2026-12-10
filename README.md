# Kolvum — Open Filament Optical Measurement Platform

**[English](#english) | [中文](#中文)**

![Original image, probe-calibrated print and photo-calibrated print](docs/images/straw-hat-comparison.jpg)

---

## English

Kolvum is an optical measurement platform for 3D-printing filament. The probe measures a printed thickness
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
| Klipper / Moonraker (Snapmaker U1) | Reads the filament channels and stores optical profiles in the Moonraker database |

Planned: reflectance spectra, TD (transmission distance), fluorescent and glow-in-the-dark filaments.

### Probe vs photo calibration
The same image printed twice on the same printer, with the same four filaments (yellow, red, blue and white PLA)
and the same 0.08 mm layers. The only difference is the material data: one set measured with the probe, the
other from photo-based calibration. Both prints were photographed in RAW with a 24-patch colour card and
colour-corrected the same way.

- **Hair:** the photo-calibrated print turns it red-brown with orange strands. The probe print keeps the
  original's dark brown.
- **Sea and railings:** the photo-calibrated print has a green cast; the probe print does not.
- **The slicer preview did not show these differences.** Both previews looked almost the same, so the
  difference comes from the material data alone.

![Hair close-up: original, probe, photo](docs/images/straw-hat-hair.jpg)

We then reconstructed the layer stacks each print actually used from its G-code, and computed their colours
with the probe-measured parameters. For both prints, including the photo-calibrated one, the computed colours
match the real prints to a mean ΔE2000 of 3.4. The probe data describes how these filaments really behave,
whichever data the image was planned with.

### Test results and limitations
More results (colour card accuracy, repeatability, fluorescent filaments) and what accurate data can and cannot
fix: [docs/findings.md](docs/findings.md). In short, the filament set still limits which colours are possible,
very saturated blues and reds remain hard for layer stacking, and printer settings, filament batch and viewing
light all affect the print.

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
| `tools/` | WebUI mock (no hardware needed) and tests |

Probe firmware is distributed as binary releases.

### Quick start
```sh
node tools/webui_mock.mjs            # WebUI against a simulated probe: http://localhost:8765/
python -m pytest tools lumina-plugin/tests -q
node tools/test_u1_integration.mjs
```
The mock serves the WebUI's model files from `webui/core/` (see `webui/core/README.md`).

### License
- Software: [GPL-3.0-or-later](LICENSE)
- Documentation and strip models (`docs/`, `cards/`): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- The "Kolvum" name and logos (`brand/`) are not covered by these licenses; see [TRADEMARKS.md](TRADEMARKS.md)

---

## 中文

Kolvum 是一个面向 3D 打印耗材的光学测量平台。探头在自带的受控光源下测量打印出来的梯度条，
得出每种耗材真实的颜色和透光参数，直接交给切片和配色软件使用。不用拍照，也不用猜白平衡。

这个仓库包含设备通信协议、网页界面、Lumina Studio 插件、打印机与库存系统联动，以及导出格式。
你可以用它读取探头数据、接入自己的工具，或者查看探头向打印机和 Spoolman 写入了什么。

### 软件集成
| 工具 | 支持内容 |
|---|---|
| [Lumina Studio](https://github.com/lumina-layer-studio/Lumina-Layers) | 创意工坊插件，通过 USB 或 Wi-Fi 连接探头，测完直接导入材料库；也可以下载材料 ZIP 手动导入 |
| [Spoolman](https://github.com/Donkie/Spoolman) | 写入耗材颜色和光学参数（extra 字段），按 RFID 匹配料盘 |
| Klipper / Moonraker（Snapmaker U1） | 读取料盘通道，把光学参数写进 Moonraker 数据库 |

计划中：反射光谱、TD 透光度、荧光与夜光耗材的测量。

### 探头校准与拍照校准对比
同一张图、同一台打印机、同样四种耗材（黄、红、蓝、白 PLA）、同样 0.08 mm 层高各打一次，唯一的区别是材料数据：
一份用探头测量，一份来自拍照校准。两块成品都用 RAW 加 24 色卡拍摄，按同样方法校色。

- **头发：** 拍照校准版偏红棕，还夹着橙色发丝；探头版保持了原图的深棕色。
- **海面和栏杆：** 拍照校准版发绿，探头版没有。
- **切片预览里看不出这些差别。** 两版预览几乎一样，所以成品的差别完全来自材料数据。

我们还从 G-code 还原了两块板实际使用的叠层，用探头测得的参数计算颜色。两块板（包括拍照校准那块）
的计算结果与实物的平均 ΔE2000 都是 3.4。也就是说，不管图是按哪份数据排的，探头数据都能如实描述这些耗材。

### 测试结果与局限
更多结果（标准色卡准确度、重复性、荧光耗材）以及准确的数据能解决什么、不能解决什么，见
[docs/findings.md](docs/findings.md#中文)。简单说：耗材组合仍然决定能打出哪些颜色，高饱和的蓝和红仍是叠色的难点，
打印参数、耗材批次和观察光线都会影响成品。

### 许可证
- 软件：[GPL-3.0-or-later](LICENSE)
- 文档和梯度条模型（`docs/`、`cards/`）：[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- “Kolvum” 名称和标志（`brand/`）不在上述许可范围内，见 [TRADEMARKS.md](TRADEMARKS.md)
