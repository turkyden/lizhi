# 李志 iPhone 版

把 https://lizhi.dengdengju.com 装进 iPhone 的网页壳 App（SwiftUI + WKWebView，iOS 17 以上）。不上架 App Store：用自己的 Apple 账号签名，装到自己的手机上。

## 功能

- 后台和锁屏继续播放；锁屏、控制中心和耳机按键可以暂停、切歌（`LiZhi/media.js`）。
- 竖屏手机布局：顶部导航、两列专辑、底部两行播放条（`LiZhi/mobile.js`）。
- 按专辑离线下载：专辑页「播放全部」旁的「下载」，下完的歌名后带绿色 ↓。开着飞行模式也能打开 App，播放已下载的歌（`LiZhi/Offline.swift`、`LiZhi/offline.js`）。
- 绕过网站的四个问题（`LiZhi/fix.js`，见 issue #37、#38、#39、#40）。网站修好以后，`fix.js` 里对应的部分可以删掉。

## 构建和安装

需要一台 Mac、Xcode 16 或以上、XcodeGen（`brew install xcodegen`）和一个 Apple 账号。免费账号也能装，但描述文件 7 天过期，到期要重装。

```
cd ios
xcodegen generate
open LiZhi.xcodeproj
```

在 Xcode 的 Signing & Capabilities 里选自己的 Team，把 Bundle Identifier 改成自己的（例如 `com.<你的名字>.lizhi`），选中连着的 iPhone 运行即可。

也可以用命令行（`xcrun devicectl list devices` 查 iPhone 的 UDID）：

```
xcodebuild -project LiZhi.xcodeproj -scheme LiZhi -destination 'id=<UDID>' -derivedDataPath build/device -allowProvisioningUpdates DEVELOPMENT_TEAM=<Team ID> PRODUCT_BUNDLE_IDENTIFIER=<bundle ID> build
xcrun devicectl device install app --device <UDID> build/device/Build/Products/Debug-iphoneos/LiZhi.app
```

第一次装好后，在 iPhone 的「设置 > 通用 > VPN 与设备管理」里信任自己的开发者证书。

## 怎么工作

- App 用桌面 Safari 的 UA 打开网站（网站对手机 UA 会提示不支持），在页面开始加载前注入 `LiZhi/` 里的四个脚本。
- 网站以 `lizhi://lizhi.dengdengju.com/` 打开，由 `Offline.swift` 应答：网页、代码、歌单和封面先走网络，成功就在手机上留一份副本，没网时用副本。歌曲地址保持 https，在线播放直接走 jsDelivr；下载过的歌由 `offline.js` 换成本机副本。
- 只认 `lizhi.dengdengju.com` 和 jsDelivr 上的 `gh/nj-lizhi/song@` 仓库；下载接口只接受网站主页面的请求。脚本依赖网站现在的 DOM 结构和 class，改了页面结构以后请跑下面的检查。
- 副本和下载的歌在 App 的 `Library/Application Support/Offline`，不进 iCloud 备份。App 里没有删除入口，删掉 App 就清空。下载时 App 要留在前台。
- 已知：歌曲行自带的单曲下载图标在 App 里点了没有效果；「APP」页展示的是桌面版安装包。

## 检查

- `zsh offline_check.sh`：在 Mac 上用真实的 WKWebView 走一遍离线功能：在线打开、下载最小的一张专辑（约 29 MB）、断网冷启动、播放。需要联网。
- `uv run --with playwright python -I test_lizhi.py --fix LiZhi/fix.js --browser webkit`（或 `chromium`）：`fix.js` 修的四个问题。加上 `--fix LiZhi/media.js --fix LiZhi/mobile.js --fix LiZhi/offline.js --phone` 再测手机布局和下载按钮。第一次先运行 `uv run --with playwright playwright install webkit chromium`。
- `OfflineCheck/main.swift` 的脚本列表要和 `LiZhiApp.swift` 里的 `SiteView.scripts` 一起改。
