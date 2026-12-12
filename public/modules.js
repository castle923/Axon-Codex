export const modules=[
 ['memory','MEMORY CORTEX','메모 · 기록','brain-circuit','#65f5e6',-.42,-.86,'기억 보관함'],
 ['ops','DEV OPS','프로젝트 · Git','git-pull-request','#ff527c',.42,-.86,'개발 진행 관리'],
 ['code','CODE FORGE','코드 · 디버깅','square-terminal','#ff7169',-.94,-.35,'코드 분석'],
 ['finance','TRADING DESK','재정 · 거래 기록','chart-no-axes-combined','#ffc253',.94,-.35,'수입과 지출'],
 ['web','WEB SENSES','검색 · 리서치','globe','#9284ff',-.94,.35,'웹 검색'],
 ['reels','CREATIVE LAB','영상 · 릴스','clapperboard','#ed7bff',.94,.35,'릴스 편집'],
 ['calendar','CALENDAR','일정 · 알림','calendar-days','#ff9955',-.42,.86,'일정 관리'],
 ['inbox','INBOX','메일 · LinkedIn','mail','#9af877',.42,.86,'초안 작성']
].map(([id,name,caption,glyph,color,x,y,title])=>({id,name,caption,glyph,color,x,y,title}))
