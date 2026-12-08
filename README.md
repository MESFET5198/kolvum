# Kolvum — Open Filament Optical Measurement Platform

**[中文](#中文) | [English](#english)**

---

## 中文

Kolvum 是一个面向 3D 打印耗材的光学测量平台。探头用固定光源、固定几何去测打印出来的梯度条，
得到每种耗材真实的颜色和透光参数，再交给切片和配色软件使用，不再依赖拍照校色。

这个仓库是 Kolvum 的**开放部分**：设备通信协议、WebUI、Lumina 插件、打印机与库存系统联动，以及导出格式。
你可以用它读取探头数据、接入自己的工具，或者检查探头到底向你的打印机和 Spoolman 写了什么。

### 软件集成
| 工具 | 支持内容 |
|---|---|
| [Lumina Studio](https://github.com/lumina-layer-studio/Lumina-Layers) | 创意工坊插件，USB 或 Wi-Fi 直连探头，测量后直接导入材料库；也可以下载材料 ZIP 手动导入 |
| [Spoolman](https://github.com/Donkie/Spoolman) | 写入耗材颜色和光学参数（extra 字段），按 RFID 匹配料盘 |
| Klipper / Moonraker（Snapmaker U1） | 读取料盘通道，把光学参数写进 Moonraker 数据库 |

计划中：反射光谱、TD 透光度、荧光与夜光耗材的测量。

### 仓库内容
| 路径 | 内容 |
|---|---|
| `docs/protocol.md` | 设备 HTTP API 和 USB 串口桥接协议、原始数据格式 |
| `docs/export-formats.md` | Lumina 材料包、光学参数 JSON、Spoolman / Moonraker 字段 |
| `docs/user-guide.md` | 测量一种耗材的步骤 |
| `webui/` | 探头内置的网页界面 |
| `lumina-plugin/` | Lumina Studio 创意工坊插件 |
| `firmware/integrations/` | 固件中与 Moonraker、Spoolman 通信的代码 |
| `cards/strip/` | 可打印的梯度条（0.04 / 0.08 mm 层高） |
| `tools/` | WebUI 模拟器（无需硬件）和测试 |

### 哪些部分不开源
测量核心（光谱重建、E/k 拟合、荧光校正、出厂校准数据）和硬件设计不在这个仓库里，
随官方固件和插件以编译后的形式发布。测量结果全部以上面的开放格式输出，不依赖这些闭源部分也能读取和使用。
详见 `webui/core/README.md`。

### 许可证
- 软件：[GPL-3.0-or-later](LICENSE)
- 文档和梯度条模型（`docs/`、`cards/`）：[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- “Kolvum” 名称和标志（`brand/`）不在上述许可范围内，见 [TRADEMARKS.md](TRADEMARKS.md)

---

## English

Kolvum is an optical measurement platform for 3D-printing filament. The probe measures a printed thickness
ladder with a fixed light source and fixed geometry, and turns it into the filament's real colour and
transparency parameters for slicers and colour-mixing tools, instead of relying on photos.

This repository is the **open part** of Kolvum: the device protocol, the WebUI, the Lumina plugin, the printer
and inventory integrations, and the export formats. Use it to read data from the probe, connect your own
tools, or check exactly what the probe writes to your printer and to Spoolman.

### Integrations
| Tool | What it does |
|---|---|
| [Lumina Studio](https://github.com/lumina-layer-studio/Lumina-Layers) | Creative Workshop plugin: connects to the probe over USB or Wi-Fi and imports measured materials straight into the library; or download a material ZIP and import it by hand |
| [Spoolman](https://github.com/Donkie/Spoolman) | Writes the filament colour and optical profile (extra fields), matches spools by RFID |
| Klipper / Moonraker (Snapmaker U1) | Reads the filament channels, stores optical profiles in the Moonraker database |

Planned: reflectance spectra, TD (transmission distance), fluorescent and glow-in-the-dark filaments.

### Contents
| Path | Contents |
|---|---|
| `docs/protocol.md` | Device HTTP API, USB serial bridge, raw session format |
| `docs/export-formats.md` | Lumina material bundle, optical profile JSON, Spoolman / Moonraker fields |
| `docs/user-guide.md` | Measuring one filament |
| `webui/` | The web interface served by the probe |
| `lumina-plugin/` | Lumina Studio Creative Workshop plugin |
| `firmware/integrations/` | Firmware code that talks to Moonraker and Spoolman |
| `cards/strip/` | Printable gradient strips (0.04 / 0.08 mm layers) |
| `tools/` | WebUI mock (no hardware needed) and tests |

### What is not open
The measurement core (spectral reconstruction, E/k fit, fluorescence correction, factory calibration data) and
the hardware design are not in this repository; they ship compiled with the official firmware and plugin.
Every result leaves the probe in the open formats above, so you can read and use it without them.
See `webui/core/README.md`.

### Quick start
```sh
node tools/webui_mock.mjs            # WebUI against a simulated probe: http://localhost:8765/
python -m pytest tools lumina-plugin/tests -q
node tools/test_u1_integration.mjs
```
The mock needs `webui/core/fit.js` and `webui/core/reconstruction.*` (`webui/core/README.md`).

### License
- Software: [GPL-3.0-or-later](LICENSE)
- Documentation and strip models (`docs/`, `cards/`): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- The "Kolvum" name and logos (`brand/`) are not covered by these licenses; see [TRADEMARKS.md](TRADEMARKS.md)
