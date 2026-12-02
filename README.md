# 干员颜值大赏 · 明日方舟干员选美

一个纯静态、可离线运行的明日方舟干员选美小游戏。443 名干员头像已全部本地化，不依赖外网、不需要后端。

## 启动

- **推荐**：双击 `启动.bat`，用默认浏览器打开 `index.html`。
- 直接双击 `index.html` 也可以。
- 如果浏览器限制本地文件或存档，双击 `本地服务器.bat`，然后访问 <http://127.0.0.1:8788/>。

## 赛制

1. **海选**：随机两两配对，2 选 1。分批显示，可「随机补全本页」。胜者进入正赛，败者进入败者池。
2. **正赛**：单败淘汰，每轮重新随机匹配，决出胜者组冠军。
3. **复活赛**：从败者池随机抽签（64 人及以下抽 8 人，128/443 人抽 16 人），单败淘汰，冠军拿到最后一张总决赛门票。
4. **总决赛**：胜者组冠军 vs 复活赛冠军，一局定胜负。

参赛规模可选 **32 / 64 / 128 / 全员 443**，默认 64。支持 `←`/`A`、`→`/`D` 快选，进度自动保存在浏览器，刷新后可继续；结算页可复制战报。

## 素材与授权

- 干员名单与头像来自 [PRTS Wiki 干员一览](https://prts.wiki/w/干员一览)。
- 头像共 443 张，保存在 `assets/avatars/`（约 20 MB）。
- PRTS 内容遵循 **CC BY-NC-SA 4.0**。本项目仅作非商业同人娱乐，与鹰角网络无关；角色与美术版权归原作者/鹰角网络所有。
- 数据清单：`data/operators.json`；游戏实际加载 `js/operators.js`。
- 重新抓取干员与头像（需要联网）：

```bash
cd "D:\Desktop\明日方舟选美"
python tools/fetch_avatars.py
```

## 目录

```text
index.html            游戏入口
css/style.css         界面样式
js/game.js            赛制与交互逻辑
js/operators.js       443 名干员数据（脚本生成）
assets/avatars/       443 张头像
data/operators.json   干员清单（脚本生成）
tools/fetch_avatars.py 从 PRTS 抓取名单与头像
启动.bat / 本地服务器.bat
.nojekyll             GitHub Pages 静态站点标记
```

## 部署到 GitHub Pages

整个目录推到一个 **public** 仓库即可。项目全部使用相对路径，放在 `https://<用户名>.github.io/<仓库名>/` 这种子路径下也能正常运行。

### 方式 A：命令行（推荐）

先在 GitHub 网页上新建一个空仓库（不要勾选 README、.gitignore、License），然后在项目目录执行：

```bash
cd "D:\Desktop\明日方舟选美"
git init
git add .
git commit -m "Add Arknights operator beauty contest"
git branch -M main
git remote add origin https://github.com/<用户名>/<仓库名>.git
git push -u origin main
```

推送后在仓库页面进入 **Settings → Pages**：

- **Source**：`Deploy from a branch`
- **Branch**：`main`，目录选 `/ (root)`
- **Save**

等 1–2 分钟，访问 `https://<用户名>.github.io/<仓库名>/`。

### 方式 B：GitHub Desktop

1. 用 GitHub Desktop 添加本地仓库：`File → Add local repository`，选择 `D:\Desktop\明日方舟选美`。
2. 发布为 public 仓库：`Publish repository`。
3. 到仓库的 **Settings → Pages** 按上面的方式选择 `main` / `/ (root)`。

### 方式 C：网页上传

仓库首页 → `Add file → Upload files`，把本项目**根目录下的内容**拖进去。注意 `index.html` 必须位于仓库根目录，不能多套一层 `明日方舟选美/` 文件夹。443 张头像也必须在 `assets/avatars/` 下一起上传。网页上传文件较多时较慢，建议用前两种方式。

### 注意事项

- 免费账户的 GitHub Pages 需要仓库为 **public**；Pages 对静态站点有 1 GB 大小限制，本项目约 20 MB，没有问题。
- 以后更新：重新运行抓取脚本后，把 `assets/`、`js/operators.js`、`data/operators.json` 一起提交并推送，Pages 会自动重建。
- 公开部署等于公开分发这些头像素材。页面和本 README 已标注来源与 CC BY-NC-SA；请保持非商业用途。若不想公开分发素材，建议只在本地运行。
- 如果以后换成 `https://<用户名>.github.io` 根仓库，同样可用，无需修改路径。

## 已验证

- Chrome 无头端到端跑完 32 人整局：海选 → 正赛 → 复活赛抽签 → 总决赛 → 结算。
- 胜者组冠军、复活赛冠军两条夺冠路线均通过。
- 390px 手机端全流程通过；443 人海选首屏通过；控制台零报错。
- `file://` 下 localStorage 可用，刷新后可继续比赛。
