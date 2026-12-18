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

## 링크

| 종류 | 작성 예 | 동작 |
| --- | --- | --- |
| 외부 링크 | `[Tauri](https://tauri.app)` | 기본 브라우저로 열기 |
| 다른 문서 | 상단 **문서 링크** 버튼으로 삽입 → `[제목](<../../../공부/2026-12/2026-12-10/Rust 정리.md>)` | 앱 안에서 해당 문서 열기 |

문서 링크는 **상대 경로**라서 폴더를 옮겨도 깨지지 않습니다. 텍스트를 선택한 채 URL을 붙여넣으면 자동으로 링크가 됩니다.

## 단축키

| 키 | 기능 |
| --- | --- |
| `Ctrl+N` | 새 문서 (현재 주제, 오늘 날짜) |
| `Ctrl+P` / `Ctrl+Shift+F` | 제목·본문 검색 |
| `Ctrl+S` | 즉시 저장 (기본은 입력 멈춤 0.8초 후 자동 저장) |
| `Ctrl+E` | 편집 → 분할 → 보기 전환 |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+K` | 굵게 / 기울임 / 링크 |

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
└─ components/
   ├─ Sidebar.tsx            워크스페이스 / 주제 목록
   ├─ DocList.tsx            월 → 날짜 → 문서 목록
   ├─ Editor.tsx             편집기 + 툴바 + 미리보기 + 링크 클릭 처리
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
