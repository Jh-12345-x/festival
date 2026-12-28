// 내 놀이터 사이트 설정. db 칸에 Firebase Realtime Database 주소(databaseURL)를 넣으면 모든 노트북의 순위가 합쳐진다.
// 비워 두면 이 노트북에서 나온 기록만 보인다.
window.FESTIVAL = {
  db: 'https://festival-b08cf-default-rtdb.asia-southeast1.firebasedatabase.app/',
  // true로 바꾸면 입장 등록을 안 한 학번에게 안내가 한 번 떠요. 베타테스트 동안은 false, 축제 때는 true
  checkEntry: false,
};
