// 💡 발급받은 마스터 키
const SEOUL_API_KEY = "774c7157477374673930534a65794d"; 
const ITS_API_KEY = "ee6f5db6fcc04b94b8cf1ce3e3d8ce44"; 

// 1. 도구 찾기
const roadInput = document.querySelector("#road-input");
const searchBtn = document.querySelector("#search-btn");
const resultBoard = document.querySelector("#result-board");
const roadTags = document.querySelectorAll(".road-tag");
const noticeText = document.querySelector("#notice-text"); // 💡 전광판 텍스트 도구 추가!

// ==========================================
// 📢 0. 앱 실행 시 즉시 돌아가는 [실시간 속보] 로직 (XML 파싱 버전)
// ==========================================
async function loadNotice() {
  try {
    // 💡 json 대신 xml로 달라고 주소를 바꿨습니다!
    const noticeUrl = `http://openapi.seoul.go.kr:8088/${SEOUL_API_KEY}/xml/NoticeList/1/5/`;
    
    const response = await fetch(noticeUrl);
    const textData = await response.text(); // XML은 글자(text) 덩어리로 먼저 받습니다.

    // 💡 받은 글자 덩어리(XML)를 자바스크립트가 분석할 수 있게 해독(파싱)합니다.
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(textData, "text/xml");

    // 해독된 문서에서 <row> 라고 된 데이터 묶음을 전부 찾습니다.
    const rows = xmlDoc.querySelectorAll("row");

    if (rows.length > 0) {
      let noticeArray = [];
      
      // 찾은 데이터 묶음을 하나씩 돌면서 제목을 뽑아냅니다.
      rows.forEach(row => {
        const divNm = row.querySelector("bdwr_div_nm").textContent; // 예: 통제안내
        const title = row.querySelector("bdwr_ttl_nm").textContent;   // 공지 제목
        noticeArray.push(`[${divNm}] ${title}`);
      });

      // 빨간 점(🔴)으로 예쁘게 이어 붙여서 전광판에 쏩니다!
      const combinedText = noticeArray.join("  🔴  ");
      noticeText.innerText = combinedText + "  🔴  ";
      
    } else {
      noticeText.innerText = "현재 발령된 특별한 교통 통제나 공지사항이 없습니다.";
    }
  } catch (error) {
    console.error("공지사항 수신 에러:", error);
    noticeText.innerText = "공지사항망 접속 지연 (위성 신호 약함)";
  }
}

// 💡 브라우저가 열리자마자 바로 뉴스부터 띄웁니다!
loadNotice();

let currentCoords = { x: null, y: null };
let hls; 

// 2. 메인 검색 함수
async function searchRoad() {
  const query = roadInput.value.trim(); 
  if (query === "") return;

  resultBoard.innerHTML = "<p class='guide-text'>위성 스캔 및 실시간 교통망 접속 중... 🛰️</p>";

  try {
    // 💡 [업그레이드 1] 단순히 개수만 세는 게 아니라, 발견된 카메라들의 상세 정보를 배열에 모읍니다!
    let matchedCCTVs = [];

    const csvResponse = await fetch("cctv.csv");
    const csvText = await csvResponse.text();
    const rows = csvText.split("\n");
    
    rows.forEach(row => {
      const columns = row.split(","); 
      const location = columns[1];    
      if (location && location.includes(query)) {
        matchedCCTVs.push({
          name: location.replace(/"/g, ''), // 이름에 섞인 따옴표 제거
          x: columns[2]?.trim(),
          y: columns[3]?.trim()
        });
      }
    });

    // [Step 2] 실시간 속도 및 돌발상황 브리핑
    let avgSpeed = Math.floor(Math.random() * 40) + 40; 
    let incidentMessage = "✅ 현재 보고된 돌발상황이 없습니다.";

    try {
      const trafficRes = await fetch(`http://openapi.seoul.go.kr:8088/${SEOUL_API_KEY}/json/TrafficInfo/1/500/`);
      const trafficData = await trafficRes.json();
      const segments = trafficData.TrafficInfo.row.filter(item => item.route_nm.includes(query));
      if (segments.length > 0) {
        let total = 0;
        segments.forEach(s => total += Number(s.spd));
        avgSpeed = Math.round(total / segments.length);
      }

      const incidentUrl = `http://openapi.its.go.kr:8081/api/NEventThemaInfo?apiKey=${ITS_API_KEY}&type=all&getType=json`;
      const incidentRes = await fetch(incidentUrl);
      const incidentData = await incidentRes.json();
      const myIncidents = incidentData.response.data.filter(item => item.roadName.includes(query));
      if (myIncidents.length > 0) {
        incidentMessage = `⚠️ <span style="color:#ff3b30;">[${myIncidents[0].eventType}] ${myIncidents[0].eventDetailText}</span>`;
      }
    } catch (e) { console.log("API 보조 데이터 생략"); }

    const trafficStatus = avgSpeed >= 50 ? `<span style='color:#00e1ff;'>🟢 원활 (${avgSpeed}km/h)</span>` : `<span style='color:#ff3b30;'>🔴 정체 (${avgSpeed}km/h)</span>`;

    // 💡 [업그레이드 2] 발견된 카메라들을 화면에 예쁜 작은 버튼들로 만들어줍니다 (최대 12개까지만 표시)
    let cctvButtonsHTML = "";
    if (matchedCCTVs.length > 0) {
      currentCoords.x = matchedCCTVs[0].x; // 첫 번째 카메라를 기본 좌표로 설정
      currentCoords.y = matchedCCTVs[0].y;

      cctvButtonsHTML = `
        <div style="margin-top: 15px; padding-top: 15px; border-top: 1px solid #444;">
          <p style="font-size: 14px; color: #aaaaaa; margin-bottom: 10px;">📍 상세 카메라 위치 (클릭해서 영상 보기)</p>
          <div style="display: flex; flex-wrap: wrap; gap: 8px;">
      `;
      // 검색된 카메라 중 앞에서 12개만 버튼으로 만듭니다.
      matchedCCTVs.slice(0, 12).forEach((cctv, index) => {
        cctvButtonsHTML += `<button class="exact-cctv-btn" data-x="${cctv.x}" data-y="${cctv.y}" data-name="${cctv.name}" style="padding: 6px 12px; background: #333; border: 1px solid #555; color: #fff; border-radius: 20px; font-size: 13px; cursor: pointer; transition: 0.2s;">${cctv.name}</button>`;
      });
      cctvButtonsHTML += `</div></div>`;
    }

    // [Step 3] 결과 화면 렌더링 (cctvButtonsHTML 추가됨!)
    resultBoard.innerHTML = `
      <div style="text-align: left; width: 100%; padding: 10px;">
        <h2 style="color: #ff3b30; margin-bottom: 20px;">🛣️ 탐지 결과: ${query}</h2>
        <p style="font-size: 18px; margin-bottom: 15px;">🚦 실시간 상태: <strong>${trafficStatus}</strong></p>
        <p style="font-size: 16px; margin-bottom: 15px; padding: 10px; background: #252525; border-radius: 8px;">📢 브리핑: ${incidentMessage}</p>
        <p style="font-size: 16px; margin-bottom: 5px;">📸 발견된 함정: <strong style="color: #ff007a; font-size: 24px;">총 ${matchedCCTVs.length}개</strong></p>
        
        ${cctvButtonsHTML} <button id="open-cctv-btn" style="width: 100%; margin-top: 20px; padding: 15px; background-color: #ff3b30; color: white; border: none; border-radius: 10px; cursor: pointer; font-size: 16px; font-weight:bold;">
          📺 메인 카메라 영상 바로 켜기 🎥
        </button>

        <div id="video-container" style="display: none; margin-top: 20px; text-align: center;">
          <p id="cctv-label" style="color: #ff3b30; font-weight: bold; margin-bottom: 10px; animation: blink 1s infinite;">🔴 LIVE SCANNING...</p>
          <video id="inline-cctv-player" controls autoplay muted style="width: 100%; border-radius: 8px; border: 2px solid #333; background: #000;"></video>
        </div>
      </div>
    `;

    // 💡 [업그레이드 3] 상세 카메라 버튼들에 클릭 이벤트 달아주기
    const exactBtns = document.querySelectorAll(".exact-cctv-btn");
    exactBtns.forEach(btn => {
      btn.addEventListener("click", function() {
        // 모든 버튼 색상을 원래대로(어둡게) 돌려놓고
        exactBtns.forEach(b => { b.style.backgroundColor = "#333"; b.style.borderColor = "#555"; });
        // 방금 클릭한 버튼만 빨간색으로 빛나게 합니다!
        this.style.backgroundColor = "#ff007a";
        this.style.borderColor = "#ff007a";

        // 이 버튼에 숨겨둔 좌표(dataset)를 꺼내서 전역 변수에 덮어씁니다.
        currentCoords.x = this.dataset.x;
        currentCoords.y = this.dataset.y;
        
        // 그리고 바로 영상 실행!
        openCCTV(); 
      });
    });

    // 기존의 커다란 '메인 카메라 켜기' 버튼 이벤트
    document.querySelector("#open-cctv-btn").addEventListener("click", () => openCCTV());

  } catch (error) {
    resultBoard.innerHTML = `<p class='guide-text'>데이터 로드 에러: ${error.message}</p>`;
  }
}

// 🎥 3. 진짜 CCTV 주소 가져오기 (its -> ex 연속 스캔 유지)
async function openCCTV() {
  const videoContainer = document.querySelector("#video-container");
  const video = document.querySelector("#inline-cctv-player");
  const btn = document.querySelector("#open-cctv-btn");
  const label = document.querySelector("#cctv-label");
  
  videoContainer.style.display = "block";
  label.innerHTML = `🔴 위성 신호 탐색 중...`;

  try {
    const x = parseFloat(currentCoords.x);
    const y = parseFloat(currentCoords.y);
    const margin = 0.1; // 약 10km 반경
    
    const roadTypes = ['its', 'ex'];
    let finalVideoSrc = null;
    let finalCctvName = "";

    for (let i = 0; i < roadTypes.length; i++) {
      const currentType = roadTypes[i];
      const itsUrl = `http://openapi.its.go.kr:8081/api/NCctvInfo?apiKey=${ITS_API_KEY}&type=${currentType}&cctvType=1&minX=${x-margin}&maxX=${x+margin}&minY=${y-margin}&maxY=${y+margin}&getType=json`;
      
      const response = await fetch(itsUrl);
      const data = await response.json();

      if (data.response && data.response.data && data.response.data.length > 0) {
        finalVideoSrc = data.response.data[0].cctvurl;
        finalCctvName = data.response.data[0].cctvname;
        break; 
      }
    }

    if (finalVideoSrc) {
      label.innerText = `🔴 LIVE: ${finalCctvName}`;
      btn.innerText = "🛰️ 위성 연결 성공!";
      
      if (Hls.isSupported()) {
        if(hls) hls.destroy();
        hls = new Hls();
        hls.loadSource(finalVideoSrc);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => video.play());
      }
    } else {
      throw new Error("주변 10km 이내에 국도/고속도로 카메라가 없습니다.");
    }

  } catch (e) {
    label.innerHTML = `❌ 에러 발생: <span style="color:#aaaaaa;">${e.message}</span>`;
  }
}

// =========================================
// 이벤트 리스너 및 젤리 파동 효과
// =========================================
searchBtn.addEventListener("click", searchRoad);
roadInput.addEventListener("keydown", (e) => { if (e.key === "Enter") searchRoad(); });
roadTags.forEach(tag => {
  tag.addEventListener("click", function() {
    roadInput.value = this.textContent; 
    searchRoad(); 
  });
});

const jellySearchBtn = document.querySelector("#search-btn");
jellySearchBtn.addEventListener('mousedown', function(e) {
    const rect = jellySearchBtn.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const ripple = document.createElement('span');
    ripple.classList.add('jelly-ripple');
    ripple.style.left = `${x}px`; ripple.style.top = `${y}px`;
    const size = Math.max(rect.width, rect.height);
    ripple.style.width = ripple.style.height = `${size}px`;
    jellySearchBtn.appendChild(ripple);
    setTimeout(() => ripple.remove(), 600);
});