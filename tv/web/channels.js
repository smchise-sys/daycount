// 채널 편성표. 위에서부터 채널을 올리고 내리는 순서이고, 번호는 1번부터 자동으로 붙습니다.
//   hls(이름, 주소)                    : 방송사가 자기 서버에서 공개하는 m3u8
//   yt(이름, 유튜브 계정, 영상 ID, 채널 ID) : 공식 유튜브 계정의 라이브.
//       영상 ID가 없거나 끝난 방송이면 앱이 그 계정에서 지금 하는 라이브를 찾습니다.
//       채널 ID(UC...)는 브라우저에서 영상 ID 없이 라이브를 열 때만 씁니다.
(() => {
  const hls = (name, src) => ({ name, type: "hls", src });
  const yt = (name, at, src, channel) => ({ name, type: "youtube", at, src, channel });
  const EBS = (name, id) => hls(name, `https://ebsonair.ebs.co.kr/${id}/familypc1m/playlist.m3u8`);

  window.CHANNELS = [
    // 뉴스
    yt("YTN", "@ytnnews24", "aZyD6EPl6KU", "UChlgI3UHCOnwUGzWzbJ3H5w"),
    yt("연합뉴스TV", "@yonhapnewstv23", "6QZ_qc75ihU", "UCTHCOPwqNfZ0uiKOvFyhGwg"),
    yt("MBC 뉴스", "@MBCNEWS11", "q9bM12ucTIY", "UCF4Wxdo3inmxP-Y59wXDsFw"),
    yt("KBS 뉴스", "@newskbs", null, "UCcQTRi69dsVYHN3exePtZ1A"),
    yt("SBS 뉴스", "@sbsnews8", null, "UCkinYTS9IHqOEwR1Sze2JTw"),
    yt("JTBC 뉴스", "@jtbc_news", null, "UCsU-I-vHLiaMfV_ceaYz5rQ"),
    yt("채널A 뉴스", "@channelA-news", null, "UCfq4V1DAuaojnr2ryvWNysw"),
    yt("TV조선 뉴스", "@tvchosunnews", null, "UCWlV3Lz_55UaX4JsMj-z__Q"),
    yt("YTN2", "@교양있게2025", "g4z6U1yFGKk"),
    yt("YTN dmb", "@ytndmb", "B0-AnhL12vw"),
    yt("헬로tv뉴스", "@HellotvNews_Official", "6aPWpyYvDvo"),
    // 교육·공공·지역
    EBS("EBS1", "groundwavefamilypc"),
    EBS("EBS2", "ebs2familypc"),
    EBS("EBS KIDS", "ebsufamilypc"),
    EBS("EBS 플러스1", "plus1familypc"),
    EBS("EBS 플러스2", "plus2familypc"),
    EBS("EBS English", "plus3familypc"),
    yt("YTN 사이언스", "@YTNSC", "6FbEE0gmnrE"),
    hls("KTV 국민방송", "https://hlive.ktv.go.kr/live/klive_h.stream/playlist.m3u8"),
    hls("TBS", "https://cdntv.tbs.seoul.kr/tbs/_definst_/tbs_tv_web_720.smil/playlist.m3u8"),
    hls("국악방송", "https://mgugaklive.nowcdn.co.kr/gugakvideo/gugakvideo.stream/playlist.m3u8"),
    hls("서경방송", "https://live.iscs.co.kr/m_live/480p.stream/playlist.m3u8"),
    yt("CBS", "@CBSJOY", "cxtw2RuOYac"),
    yt("C채널", "@globalcch", "CDFzYy3a4v8"),
    // 드라마·예능·음악·스포츠
    yt("런닝맨", "@SBSRunningMan", "d8OvbUAxaec"),
    yt("벌거벗은 세계사", "@sapiens_studio", "b5UeAVqz4cI"),
    yt("대탈출", "@Diggle", "yNc5W-Bjpcw"),
    yt("호텔 델루나", "@sharp_ing", "Wsz_If9wZ7g"),
    yt("자이언트", "@BBACKD", "l1ivJtlM7gE"),
    yt("KBS 사극", "@kbsdramaclassic", "1bROU5AqM8w"),
    yt("SBS 시트콤", "@BBACKENT", "ZQgErmtYeTE"),
    yt("푸른거탑", "@DiggleClassic", "H3uur6g_9CA"),
    yt("렛츠고 시간탐험대", "@DiggleClassic", "vuJoalX0ke4"),
    yt("G.I. JOE", "@hasbroOfficial", "TZ3mxF4U__k"),
    yt("올 더 케이팝", "@ALLTHEKPOP", "bI2nrOdgwZ8"),
    yt("토마토클래식", "@TomatoClassic", "Bc4zsrcMsro"),
    hls("Classic Arts Showcase", "https://classicarts.akamaized.net/hls/live/1024257/CAS/master.m3u8"),
    hls("Kronehit TV", "https://bitcdn-kronehit.bitmovin.com/v2/hls/playlist.m3u8"),
    yt("JTBC GOLF", "@JTBCGOLFLove", "y0Fa_lEljWQ"),
    // 경제
    yt("한국경제TV", "@hkwowtv", "VlaCnp1fxI8"),
    yt("매일경제TV", "@MKeconomy_TV", "s9xL1DpBsfQ"),
    yt("머니투데이방송", "@mtn", "12VFt4XHSjE"),
    yt("이데일리TV", "@Edaily_TV", "5cFoz90FUMk"),
    yt("서울경제TV", "@SeoulEconomyTV", "fIHnmEmNeYg"),
    yt("연합뉴스경제TV", "@연합뉴스경제TV", "yhpbioCP6nA"),
    yt("토마토리빙", "@Tomatoliving", "M7a5wVnkcug"),
    // 홈쇼핑
    hls("GS샵", "http://gstv-gsshop.gsshop.com/gsshop_hd/_definst_/gsshop_hd.stream/playlist.m3u8"),
    hls("GS마이샵", "http://gstv-myshop.gsshop.com/myshop_hd/_definst_/myshop_hd.stream/playlist.m3u8"),
    hls("현대홈쇼핑", "https://livejj.hyundaihmall.com:8443/live/ngrp:hmall.stream_pc/playlist.m3u8"),
    hls("현대홈쇼핑+샵", "https://dtvstreaming.hyundaihmall.com/newcjp3/_definst_/newcjpstream.smil/playlist.m3u8"),
    hls("CJ온스타일", "http://live-ch1.cjonstyle.net/cjmalllive/_definst_/stream2/playlist.m3u8"),
    hls("CJ온스타일+", "http://live-ch2.cjmall.net/cjosplus/_definst_/live2/playlist.m3u8"),
    hls("W쇼핑", "http://liveout.catenoid.net/live-05-wshopping/wshopping_1500k/playlist.m3u8"),
    hls("공영쇼핑", "http://etv.publichs.com/live5.stream/playlist.m3u8"),
    hls("KT알파 쇼핑", "https://livetv.kshop.co.kr/klive/_definst_/smil:klive.smil/playlist.m3u8"),
    yt("QVC Japan", "@QVCJapan", "haFjd0713ZQ"),
    // 해외
    yt("NHK WORLD", "@NHKWORLDJAPAN", "IimtbuqYIE8"),
    yt("NTV News 24", "@ntv_news", "t9kwjZBLI-A"),
    yt("TBS NEWS DIG", "@tbsnewsdig", "Anr15FA9OCI"),
    yt("ANN", "@ANNnewsCH", "coYw-eVU0Ks"),
    yt("NBN", "@NagoyaTVnewsCH", "-C6FE2m7kX8"),
    yt("KTS 가고시마", "@KagoshimaNewsKTS", "j0SW3bmbiMc"),
    yt("ABC News", "@ABCNews", "KQhNZQ_Uag8"),
    yt("Sky News", "@SkyNews", "53SxFKpbKDE"),
    yt("FRANCE 24", "@France24_en", "HvZt-nh9sGg"),
    yt("Bloomberg", "@markets", "QB5BNdBFujE"),
    // 라이브캠
    yt("한강", "@DailySeoul", "RVvYQghFCXk"),
    yt("롯데월드", "@GiGAeyesLiveTV", "GRwcf4_ZDYo"),
    yt("광안대교", "@gwangan_bridge", "m_EmGDe_P84"),
    yt("시부야 교차로", "@FNNnewsCH", "dfVK7ld38Ys"),
  ].map((ch, i) => ({ no: i + 1, ...ch }));
})();
