// 채널 편성표. 위에서부터 채널을 올리고 내리는 순서입니다.
//   no   : 채널 번호 (숫자 키로 바로 이동)
//   name : 화면에 보이는 이름
//   type : "youtube" = 방송사 공식 유튜브 채널의 라이브 (src = 채널 ID, UC...)
//          "hls"     = 방송사가 공개한 m3u8 주소 (src = https://...)
window.CHANNELS = [
  { no: 1, name: "YTN", type: "youtube", src: "UChlgI3UHCOnwUGzWzbJ3H5w" },
  { no: 2, name: "연합뉴스TV", type: "youtube", src: "UCTHCOPwqNfZ0uiKOvFyhGwg" },
  { no: 3, name: "KBS 뉴스", type: "youtube", src: "UCcQTRi69dsVYHN3exePtZ1A" },
  { no: 4, name: "MBC 뉴스", type: "youtube", src: "UCF4Wxdo3inmxP-Y59wXDsFw" },
  { no: 5, name: "SBS 뉴스", type: "youtube", src: "UCkinYTS9IHqOEwR1Sze2JTw" },
  { no: 6, name: "JTBC 뉴스", type: "youtube", src: "UCsU-I-vHLiaMfV_ceaYz5rQ" },
  { no: 7, name: "채널A 뉴스", type: "youtube", src: "UCfq4V1DAuaojnr2ryvWNysw" },
  { no: 8, name: "TV조선 뉴스", type: "youtube", src: "UCWlV3Lz_55UaX4JsMj-z__Q" },
  { no: 9, name: "MBN 뉴스", type: "youtube", src: "UCG9aFJTZ-lMCHAiO1KJsirg" },
];
