const http=require("http"),fs=require("fs"),path=require("path");const {WebSocketServer}=require("ws");
const PORT=process.env.PORT||3000,rooms=new Map(),root=path.join(__dirname,"public");
const questions=[
["¿Cuál es el planeta más grande?",["Marte","Júpiter","Venus","Mercurio"],1],["¿Cuántos lados tiene un hexágono?",["5","6","7","8"],1],
["¿Cuál es el rey de la selva?",["Tigre","Elefante","León","Guepardo"],2],["¿En qué continente está Argentina?",["Europa","Asia","América","África"],2],
["¿Cuánto es 9 × 7?",["56","63","72","67"],1],["¿Cuál es el océano más grande?",["Atlántico","Índico","Ártico","Pacífico"],3],
["¿Qué animal es el más rápido en tierra?",["León","Guepardo","Caballo","Antílope"],1],["¿Cuántos colores tiene el arcoíris?",["5","6","7","8"],2],
["¿Cuál es el metal cuyo símbolo es Au?",["Plata","Oro","Cobre","Hierro"],1],["¿Qué instrumento tiene teclas blancas y negras?",["Guitarra","Violín","Piano","Flauta"],2]
];
const send=(ws,x)=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify(x))};
function state(r){return {type:"state",code:r.code,phase:r.phase,game:r.game,players:[...r.players.values()].map(p=>({id:p.id,name:p.name,avatar:p.avatar,score:p.score,taps:p.taps||0,done:!!p.done,progress:(p.inputs||[]).length})),q:r.phase==="playing"&&r.game==="trivia"?r.questions[r.i]:null,i:r.i,prompt:r.prompt,answers:r.answers||{},sequence:r.phase==="showing"?r.sequence:undefined,sequenceLength:r.sequence?.length||0}}
function broadcast(r){const s=state(r);send(r.host,s);for(const p of r.players.values())send(p.ws,s)}
function code(){let s;do{s=Math.random().toString(36).slice(2,6).toUpperCase()}while(rooms.has(s));return s}
function finish(r,msg){clearTimeout(r.timer);r.phase="results";r.prompt=msg||"¡Partida terminada!";broadcast(r)}
const server=http.createServer((req,res)=>{let p=decodeURIComponent(new URL(req.url,"http://x").pathname);if(p==="/")p="/index.html";const f=path.join(root,p.replace(/^\/+/, ""));if(!f.startsWith(root)){res.writeHead(403);return res.end("Forbidden")}fs.readFile(f,(e,b)=>{if(e){res.writeHead(404);return res.end("Not found")}const ext=path.extname(f);res.writeHead(200,{"Content-Type":({".css":"text/css",".js":"text/javascript",".svg":"image/svg+xml",".png":"image/png"}[ext]||"text/html"),"Cache-Control":"no-cache"});res.end(b)})});
const wss=new WebSocketServer({server});wss.on("connection",ws=>{ws.on("message",raw=>{let m;try{m=JSON.parse(raw)}catch{return}
if(m.type==="create"){const c=code(),r={code:c,host:ws,players:new Map(),phase:"lobby",game:null,i:0};rooms.set(c,r);ws.room=c;ws.host=true;send(ws,{type:"created",code:c});broadcast(r);return}
if(m.type==="join"){const r=rooms.get(String(m.code||"").toUpperCase());if(!r)return send(ws,{type:"error",message:"Código incorrecto. Revisalo e intentá otra vez."});if(r.players.size>=4)return send(ws,{type:"error",message:"La sala está completa (4 jugadores)."});if(r.phase!=="lobby")return send(ws,{type:"error",message:"La partida ya comenzó."});const id=Math.random().toString(36).slice(2,9);const avatars=["🦊","🐸","🐼","🦄","🐯","🐵","🐙","🐲"];r.players.set(id,{id,ws,name:String(m.name||"Jugador").slice(0,14),avatar:avatars.includes(m.avatar)?m.avatar:"🎮",score:0,answer:null,taps:0,inputs:[],done:false});ws.room=r.code;ws.player=id;send(ws,{type:"joined",id});broadcast(r);return}
const r=rooms.get(ws.room);if(!r)return;
if(ws.host){
if(m.type==="start"&&r.players.size){clearTimeout(r.timer);r.game=["trivia","reaction","tap","memory"].includes(m.game)?m.game:"trivia";r.phase="playing";r.i=0;r.prompt="";r.answers={};r.players.forEach(p=>{p.score=0;p.answer=null;p.taps=0;p.inputs=[];p.done=false});
if(r.game==="trivia")r.questions=[...questions].sort(()=>Math.random()-.5).slice(0,8);
if(r.game==="reaction"){r.prompt="Esperen la señal…";r.timer=setTimeout(()=>{if(r.phase==="playing"){r.prompt="¡AHORA!";r.started=Date.now();broadcast(r)}},1800+Math.random()*3200)}
if(r.game==="tap"){r.prompt="¡A tocar! El primero en llegar a 10 gana."}
if(r.game==="memory"){r.sequence=Array.from({length:5},()=>1+Math.floor(Math.random()*4));r.phase="showing";r.prompt="¡Memorizá la secuencia!";broadcast(r);r.timer=setTimeout(()=>{if(r.phase==="showing"){r.phase="playing";r.prompt="Repetí la secuencia desde tu celular.";broadcast(r)}},3500);return}
broadcast(r)}
if(m.type==="next"&&r.game==="trivia"&&r.phase==="playing"){if(r.i<r.questions.length-1){r.i++;r.answers={};r.players.forEach(p=>p.answer=null)}else finish(r,"¡Trivia terminada!");broadcast(r)}
if(m.type==="back"){clearTimeout(r.timer);r.phase="lobby";r.game=null;r.prompt="";broadcast(r)}
}else{const p=r.players.get(ws.player);if(!p)return;
if(m.type==="answer"&&r.game==="trivia"&&r.phase==="playing"&&p.answer===null){const choice=Number(m.choice);if(!Number.isInteger(choice)||choice<0||choice>3)return;p.answer=choice;r.answers[p.id]=choice;if(choice===r.questions[r.i][2])p.score+=100;broadcast(r)}
if(m.type==="reaction"&&r.game==="reaction"&&r.prompt==="¡AHORA!"&&p.answer===null){p.answer=Date.now()-r.started;p.score=p.answer;if([...r.players.values()].every(x=>x.answer!==null)){const winner=[...r.players.values()].sort((a,b)=>a.score-b.score)[0];finish(r,"🏆 ¡"+winner.name+" ganó con "+winner.score+" ms!")}else broadcast(r)}
if(m.type==="tap"&&r.game==="tap"&&r.phase==="playing"&&p.taps<10){p.taps++;if(p.taps===10){p.done=true;p.score=Math.max(0,110-p.taps*10)}if([...r.players.values()].every(x=>x.taps>=10)){const winner=[...r.players.values()].sort((a,b)=>a.taps-b.taps)[0];finish(r,"🏆 ¡"+winner.name+" completó los 10 toques!")}else broadcast(r)}
if(m.type==="memory"&&r.game==="memory"&&r.phase==="playing"&&!p.done){const n=Number(m.value);if(!Number.isInteger(n)||n<1||n>4)return;const pos=p.inputs.length;p.inputs.push(n);if(n!==r.sequence[pos]){p.done=true;p.score=0}else if(p.inputs.length===r.sequence.length){p.done=true;p.score=500}if([...r.players.values()].every(x=>x.done)){const winner=[...r.players.values()].sort((a,b)=>b.score-a.score)[0];finish(r,winner.score?"🏆 ¡"+winner.name+" recordó toda la secuencia!":"¡Ronda de memoria terminada!")}else broadcast(r)}
}
});ws.on("close",()=>{const r=rooms.get(ws.room);if(!r)return;if(ws.host){r.host=null;clearTimeout(r.timer)}if(ws.player)r.players.delete(ws.player);broadcast(r);if(!r.host&&!r.players.size)rooms.delete(r.code)})});
server.listen(PORT,"0.0.0.0",()=>console.log("Fiesta TV escuchando en "+PORT));