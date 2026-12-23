# myPersonalDoc

폴더 하나에 개인 문서를 Markdown으로 정리하는 데스크톱 앱 (Rust + Tauri v2 + React).

- 원하는 폴더를 **워크스페이스**로 연결
- **주제(대분류)** 를 만들고, 그 안에서 문서 작성
- 문서는 **생성 날짜에 따라 자동 분류**
- Markdown 편집 / 미리보기 / 분할 보기, 하이퍼링크(외부 URL·다른 문서) 지원
- 폴더만 통째로 옮기면 다른 컴퓨터에서도 그대로 이어서 사용 (앱 전용 DB 없음)

## 폴더 규칙

```
[선택 폴더]/
├─ .mypersonaldoc/          앱 메타데이터
│  ├─ workspace.json        워크스페이스 표식 (형식 버전)
│  └─ trash/                삭제한 문서가 이동되는 곳
├─ 업무 일지/                주제 (사용자가 생성)
│  ├─ .mypersonaldoc/       주제 메타데이터 (topic.json: 즐겨찾기 등)
│  ├─ 2026-12/              [Year-Month]  자동
│  │  └─ 2026-12-18/        [Date]        자동
│  │     └─ 회의 메모.md     문서
│  └─ 2026-11/ ...
└─ 공부/ ...
```

- 날짜 폴더 이름은 `YYYY-MM` / `YYYY-MM-DD` 입니다. (형식은 `src-tauri/src/workspace.rs`의 `MONTH_FMT`, `DAY_FMT`)
- 규칙에 맞지 않는 파일/폴더(이미지, `.git` 등)는 앱이 무시하므로 같은 폴더에 두어도 됩니다.
- 이름에는 Windows에서 쓸 수 없는 문자(`\ / : * ? " < > |`)를 쓸 수 없습니다.
- 앱 설정(마지막으로 연 폴더, 최근 목록)은 문서 폴더가 아니라 OS 설정 폴더에 저장됩니다.
  - Windows: `%APPDATA%\com.davidleeeee.mypersonaldoc\config.json`

## 주제별 메타데이터 · 즐겨찾기

각 주제 폴더 안의 `.mypersonaldoc/topic.json`에 그 주제의 설정과 목록(지금은 즐겨찾기)이 저장됩니다.
주제 폴더와 함께 이동하고, 경로가 주제 기준이라 주제 이름을 바꿔도 그대로 유지됩니다.

```json
{
  "formatVersion": 1,
  "favorites": ["2026-12/2026-12-18/신규사업 검토.md"]
}
```

폴더·메타데이터 규칙, 새 기능을 추가하는 방법, AI 등 외부 도구가 다루는 방법은
**[docs/FOLDER_SPEC.md](docs/FOLDER_SPEC.md)** 에 정리되어 있습니다.

## 링크

| 종류 | 작성 예 | 동작 |
| --- | --- | --- |
| 외부 링크 | `[Tauri](https://tauri.app)` | 기본 브라우저로 열기 |
| 다른 문서 | 상단 **문서 링크** 버튼으로 삽입 → `[제목](<../../../공부/2026-12/2026-12-10/Rust 정리.md>)` | 앱 안에서 해당 문서 열기 |

문서 링크는 **상대 경로**라서 폴더를 옮겨도 깨지지 않습니다. 텍스트를 선택한 채 URL을 붙여넣으면 자동으로 링크가 됩니다.

## 화면 구성

- **사이드바**: 워크스페이스, 검색, 주제 목록
- **탐색 탭**: 선택한 주제의 문서를 월 → 날짜 순으로 표시
  - 오른쪽 경계를 드래그해서 너비 조절 (200~560px, 더블클릭하면 기본값, 포커스 후 ←/→ 키도 가능). 너비는 기억됨
  - 모서리 버튼(또는 `Ctrl+\`)으로 닫고, 문서 제목 왼쪽 버튼이나 주제 클릭으로 다시 열림
  - 맨 위 **즐겨찾기**: 그 주제에서 날짜와 상관없이 항상 위에 표시. 문서 제목 옆 ☆(또는 ⋯ 메뉴)로 고정/해제
  - 즐겨찾기 바와 년-월 묶음은 각각 접을 수 있고, 접힌 상태는 워크스페이스마다 기억
- **문서 상단바**: 위치(주제 › 날짜) + 제목, 저장 상태, **보기 | 편집** 토글, 미리보기 나란히 보기 버튼, ⋯ 더보기
  - 기존 문서는 보기로 열리고, 편집으로 바꾸면 원문 + 미리보기 분할 화면
  - ⋯ 더보기: 문서 링크 넣기, 이름 바꾸기, 폴더에서 보기, 단축키, 삭제

## 디자인

- 문서가 주인공, 주변 UI는 흑연색. 색(잉크 블루 `#3A55D9`)은 "지금 활성인 것"에만 사용
- 글꼴: Pretendard Variable(UI·본문), JetBrains Mono(원문 편집) — 앱에 포함되어 오프라인에서도 동일
- 아이콘: lucide-react
- 라이트/다크 모드는 OS 설정을 따름 (`src/styles.css` 맨 위 토큰만 바꾸면 전체 색 변경)

## 단축키 · 편의 기능

| 키 | 기능 |
| --- | --- |
| `Ctrl+N` | 새 문서 (현재 주제, 오늘 날짜) |
| `Ctrl+P` / `Ctrl+Shift+F` | 제목·본문 검색 |
| `Ctrl+S` | 즉시 저장 (기본은 입력 멈춤 0.8초 후 자동 저장) |
| `Ctrl+E` | 보기 ↔ 편집(분할) |
| `Ctrl+\` | 탐색 탭 열기/닫기 |
| `Enter` | 목록·체크리스트·번호(+1)·인용 자동 이어쓰기. 빈 항목에서 누르면 목록 끝 (중첩이면 한 단계 내어쓰기) |
| `Shift+Enter` | 기호 없이 줄바꿈 (같은 항목 안에서 다음 줄) |
| `Tab` / `Shift+Tab` | 목록 들여쓰기 / 내어쓰기 (여러 줄 선택 가능) |
| `Ctrl+Enter` | 체크박스 만들기 / 체크 전환 |
| `Alt+↑` / `Alt+↓` | 줄 위/아래 이동 |
| `Ctrl+Shift+D` | 줄 복제 |
| `Ctrl+1/2/3`, `Ctrl+0` | 제목 수준 지정 / 해제 |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+Shift+X` / `Ctrl+K` | 굵게 / 기울임 / 취소선 / 링크 |
| 선택 후 `*` `` ` `` `~` `(` `[` `"` | 선택한 글자 감싸기 |
| 선택 후 URL 붙여넣기 | `[선택한 글자](URL)` 링크로 변환 |
| 형광펜 버튼 → 드래그 | 원문·미리보기 어디서든 드래그한 곳을 노란색으로 칠하기 (`==텍스트==`), 칠한 곳을 다시 드래그하면 지우기, `Esc`로 펜 끄기 |
| `Ctrl+Shift+H` | 선택한 글자 칠하기 / 지우기 |
| `Ctrl+Z` / `Ctrl+Y` | 되돌리기 / 다시 하기 (드래그·서식 한 번 = 한 단계, 연속 입력은 묶음, 미리보기에 초점이 있어도 동작) |
| 보기 모드에서 체크박스 클릭 | 원문의 `[ ]` ↔ `[x]` 바로 변경 (자동 저장) |

편의 기능 로직은 `src/editing.ts`(순수 함수)에 있고 `npm test`로 테스트할 수 있습니다.

## 개발 환경 (Windows)

사전 설치:
1. [Rust](https://www.rust-lang.org/tools/install) (rustup)
2. [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) – "C++를 사용한 데스크톱 개발"
3. WebView2 (Windows 10/11에는 기본 설치되어 있음)
4. Node.js 20 이상

설치 및 실행:

```
npm install
npm run tauri dev
```

배포용 exe 빌드:

```
npm run tauri build
```

결과물:
- 실행 파일: `src-tauri/target/release/my-personal-doc.exe`
- 설치 파일: `src-tauri/target/release/bundle/nsis/`, `src-tauri/target/release/bundle/msi/`

## 릴리스 (GitHub에서 exe 받기)

`.github/workflows/release.yml`이 GitHub의 Windows 머신에서 빌드해 **Releases**에 설치 파일을 올립니다.
버전은 `package.json`의 `version` 하나로 관리합니다 (`tauri.conf.json`이 이를 참조).

```
npm version patch
git push --follow-tags
```

- `npm version patch`: 0.1.0 → 0.1.1 로 올리고 커밋과 `v0.1.1` 태그를 만듦 (`minor`, `major`도 가능)
- 태그가 push되면 빌드 시작 → 약 10~15분 뒤 저장소의 Releases에 `myPersonalDoc_0.1.1_x64-setup.exe`, `.msi` 등록
- 버전을 올리지 않고 다시 빌드하려면: GitHub 저장소 > Actions > Release (Windows) > Run workflow
- 코드 서명을 하지 않았으므로 첫 실행 시 SmartScreen 경고가 나오면 "추가 정보" → "실행"

## 자동 업데이트

설치된 앱은 켜질 때마다 GitHub Releases의 `latest.json`을 확인하고, 새 버전이 있으면
받은 뒤 5초 후 저장 → 설치 → 다시 시작합니다 (오른쪽 아래 알림에서 "나중에"로 미룰 수 있음).
개발 모드(`npm run tauri dev`)에서는 확인하지 않습니다.

처음 한 번 서명 키를 만들어 GitHub Secrets에 등록해야 합니다. 방법은
`.github/workflows/release.yml` 맨 위 주석에 있습니다.

- 업데이트 주소: `src-tauri/tauri.conf.json` > `plugins.updater.endpoints`
- 화면 처리: `src/components/UpdateBanner.tsx`
- 서명 개인키를 잃어버리면 설치된 앱이 자동 업데이트를 받지 못하므로 따로 백업해 두세요.

Rust 로직 테스트:

```
cd src-tauri
cargo test
```

## 코드 구조

```
src/                         프론트엔드 (React + TypeScript)
├─ App.tsx                   전체 상태, 자동 저장, 단축키
├─ api.ts                    Rust 명령 호출 래퍼 + 타입
├─ markdown.ts               marked + DOMPurify 렌더링, 상대 링크 계산
├─ editing.ts                Enter/Tab/줄 이동·형광펜 등 입력 편의 기능 (+ editing.test.ts)
├─ cmHighlight.ts            원문 편집기에서 ==텍스트== 를 하이라이트로 표시 (커서가 닿으면 == 드러남)
└─ components/
   ├─ Sidebar.tsx            워크스페이스 / 주제 목록
   ├─ DocList.tsx            월 → 날짜 → 문서 목록
   ├─ Editor.tsx             원문 편집기(CodeMirror 6) + 툴바 + 미리보기 + 링크/체크박스 클릭 처리
   ├─ Menu.tsx               ⋯ 더보기 메뉴
   ├─ Resizer.tsx            탐색 탭 너비 조절 핸들
   ├─ HelpDialog.tsx         단축키 도움말
   ├─ DocFinder.tsx          검색 / 문서 링크 선택 모달
   ├─ PromptDialog.tsx       이름 입력 모달
   └─ WelcomeScreen.tsx      폴더 선택 화면
src-tauri/                   백엔드 (Rust)
├─ src/workspace.rs          폴더 규칙, 문서 CRUD, 검색, 경로 검증 (+ 단위 테스트)
├─ src/config.rs             앱 설정 (마지막 폴더, 최근 목록)
├─ src/lib.rs                Tauri 명령 등록
└─ capabilities/default.json 프론트엔드 권한 (다이얼로그, 링크 열기)
```

보안: 프론트엔드는 항상 `주제/YYYY-MM/YYYY-MM-DD/제목.md` 형식의 상대 경로만 보내며, Rust 쪽에서 형식을 검증하므로 워크스페이스 밖 파일에는 접근할 수 없습니다.

## 앞으로 (아이디어)

- 문서 내 이미지 첨부 (날짜 폴더에 함께 저장)
- 주제 삭제 / 문서 다른 주제로 이동
- AI 연동 (문서 요약, 초안 작성, 워크스페이스 전체 질의)
- 클라우드 동기화 (폴더 기반이라 OneDrive / Git 등으로도 바로 가능)
