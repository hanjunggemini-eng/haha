import React, { useState, useMemo, useEffect } from 'react';
import { 
  Truck, 
  MapPin, 
  FileText, 
  Trash2, 
  Plus, 
  AlertCircle, 
  CheckCircle2, 
  Navigation, 
  Printer, 
  Home, 
  Camera, 
  Map as MapIcon, 
  List,
  Save,
  Loader2,
  Sparkles,
  MessageSquare,
  X,
  RotateCcw,
  ArrowRight
} from 'lucide-react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc, collection, onSnapshot, query, deleteDoc, writeBatch } from 'firebase/firestore';

// --- Firebase 구성 및 안전한 초기화 (Vercel 빌드 에러 방지) ---
const getFirebaseConfig = () => {
  try {
    // 샌드박스 환경의 변수 확인
    if (typeof __firebase_config !== 'undefined' && __firebase_config) {
      return JSON.parse(__firebase_config);
    }
  } catch (e) {
    console.warn("Using fallback Firebase config");
  }
  
  // Vercel 환경 변수 또는 기본값 사용
  return {
    apiKey: "YOUR_API_KEY",
    authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_PROJECT_ID.appspot.com",
    messagingSenderId: "YOUR_SENDER_ID",
    appId: "YOUR_APP_ID"
  };
};

const firebaseConfig = getFirebaseConfig();
// 중복 초기화 방지
const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'vic-routing-pro-v1';

const WAREHOUSE_LOCATION = "55 Lexton Rd, Box Hill North VIC 3129";
const apiKey = ""; // Gemini API 키

const App = () => {
  const [user, setUser] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadStatus, setUploadStatus] = useState(null);
  const [homeSuburb, setHomeSuburb] = useState("");
  const [viewMode, setViewMode] = useState('list');
  
  // AI 및 UI 상태
  const [routeInsight, setRouteInsight] = useState("");
  const [isGeneratingInsight, setIsGeneratingInsight] = useState(false);
  const [isInsightOpen, setIsInsightOpen] = useState(false);
  const [activeDraft, setActiveDraft] = useState(null);
  const [selectedMapGroup, setSelectedMapGroup] = useState(null);

  // --- 인증 및 데이터 동기화 ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error("Auth error:", err);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    
    // 유저 설정 가져오기
    const settingsRef = doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'location');
    getDoc(settingsRef).then(snap => { 
      if (snap.exists()) setHomeSuburb(snap.data().homeSuburb || ""); 
    });
    
    // 잡 리스트 실시간 구독
    const jobsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'jobs');
    const unsubscribeJobs = onSnapshot(query(jobsRef), (snapshot) => {
      setJobs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (err) => console.error("Firestore Error:", err));
    
    return () => unsubscribeJobs();
  }, [user]);

  // 집 주소 저장 함수
  const saveHomeSuburb = async (value) => {
    setHomeSuburb(value);
    if (!user) return;
    try {
      const settingsRef = doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'location');
      await setDoc(settingsRef, { homeSuburb: value }, { merge: true });
    } catch (err) {
      console.error("Failed to save home suburb:", err);
    }
  };

  // --- 지역 데이터 ---
  const suburbDataMap = {
    "Box Hill North": { dist: 0, x: 55, y: 45 },
    "Box Hill": { dist: 2, x: 56, y: 48 },
    "Blackburn": { dist: 4, x: 62, y: 47 },
    "Doncaster": { dist: 5, x: 54, y: 38 },
    "Balwyn": { dist: 6, x: 48, y: 46 },
    "Burwood": { dist: 7, x: 54, y: 55 },
    "Mitcham": { dist: 8, x: 68, y: 46 },
    "Camberwell": { dist: 9, x: 44, y: 50 },
    "Vermont": { dist: 10, x: 66, y: 54 },
    "Ringwood": { dist: 12, x: 74, y: 46 },
    "Glen Waverley": { dist: 14, x: 64, y: 65 },
    "Melbourne CBD": { dist: 15, x: 35, y: 50 },
    "Preston": { dist: 16, x: 42, y: 32 },
    "Clayton": { dist: 18, x: 62, y: 75 },
    "Reservoir": { dist: 18, x: 40, y: 25 },
    "St Albans": { dist: 22, x: 15, y: 35 },
    "Bundoora": { dist: 22, x: 48, y: 20 },
    "Footscray": { dist: 25, x: 28, y: 52 },
    "Epping": { dist: 28, x: 42, y: 15 },
    "Sunshine": { dist: 30, x: 20, y: 48 },
    "Dandenong": { dist: 32, x: 75, y: 85 },
    "Point Cook": { dist: 35, x: 15, y: 75 },
    "Werribee": { dist: 45, x: 10, y: 85 },
    "Frankston": { dist: 55, x: 70, y: 95 },
    "Geelong": { dist: 85, x: 5, y: 95 }
  };

  const getSuburbInfo = (suburb) => suburbDataMap[suburb] || { dist: 25, x: Math.random() * 80 + 10, y: Math.random() * 80 + 10 };

  const calculateDistance = (coord1, coord2) => {
    return Math.sqrt(Math.pow(coord1.x - coord2.x, 2) + Math.pow(coord1.y - coord2.y, 2));
  };

  // --- 경로 최적화 알고리즘: 창고 근처 시작 -> 집 근처 종료 ---
  const processedGroups = useMemo(() => {
    if (jobs.length === 0) return [];

    const suburbGroups = {};
    jobs.forEach(job => {
      if (!suburbGroups[job.suburb]) {
        suburbGroups[job.suburb] = {
          suburb: job.suburb,
          coords: getSuburbInfo(job.suburb),
          items: []
        };
      }
      suburbGroups[job.suburb].items.push(job);
    });

    const unvisited = Object.values(suburbGroups);
    const route = [];
    let currentPos = getSuburbInfo("Box Hill North");
    const homeCoords = homeSuburb ? getSuburbInfo(homeSuburb) : null;

    while (unvisited.length > 0) {
      let bestIndex = 0;
      let minScore = Infinity;

      for (let i = 0; i < unvisited.length; i++) {
        const distFromCurrent = calculateDistance(currentPos, unvisited[i].coords);
        let score = distFromCurrent;

        if (homeCoords) {
          const distToHome = calculateDistance(unvisited[i].coords, homeCoords);
          // 집에서 먼 곳을 먼저 방문하게 유도하여 퇴근 동선 최적화
          score = distFromCurrent - (distToHome * 0.4);
        }

        if (score < minScore) {
          minScore = score;
          bestIndex = i;
        }
      }

      const nextSuburb = unvisited.splice(bestIndex, 1)[0];
      route.push(nextSuburb);
      currentPos = nextSuburb.coords;
    }

    return route.map((group, index) => ({
      ...group,
      groupId: `Group ${String.fromCharCode(65 + index)}`,
      distanceFromStart: group.coords.dist
    }));
  }, [jobs, homeSuburb]);

  // --- API 및 유틸리티 ---
  const fetchGemini = async (payload, retries = 5, delay = 1000) => {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!response.ok) throw new Error("API Error");
      return await response.json();
    } catch (error) {
      if (retries > 0) {
        await new Promise(r => setTimeout(r, delay));
        return fetchGemini(payload, retries - 1, delay * 2);
      }
      throw error;
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file || !user) return;
    setIsProcessing(true);
    setUploadStatus("AI Analyzing...");
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64Data = reader.result.split(',')[1];
        const prompt = `Extract Job No (8 or 4 start), WOT No (starts with WOT), Company, Suburb. Return ONLY JSON array.`;
        const result = await fetchGemini({ 
          contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: file.type, data: base64Data } }] }], 
          generationConfig: { responseMimeType: "application/json" } 
        });
        const extractedData = JSON.parse(result.candidates?.[0]?.content?.parts?.[0]?.text || "[]");
        
        const validData = extractedData.filter(item => {
          const jNo = item?.jobNo?.toString() || "";
          const wNo = item?.wotNo?.toString() || "";
          return (jNo.startsWith('8') || jNo.startsWith('4')) && wNo.toUpperCase().startsWith('WOT');
        }).map(item => ({ 
          jobNo: item.jobNo.toString(), 
          wotNo: item.wotNo.toString(), 
          company: item.company || "N/A", 
          suburb: item.suburb || "Unknown" 
        }));

        if (validData.length > 0) {
          const batch = writeBatch(db);
          validData.forEach(d => batch.set(doc(collection(db, 'artifacts', appId, 'users', user.uid, 'jobs')), d));
          await batch.commit();
          setUploadStatus(`${validData.length} Jobs Added.`);
        } else setUploadStatus("No valid data.");
        e.target.value = "";
      };
      reader.readAsDataURL(file);
    } catch (err) { setUploadStatus("Processing error."); } finally { setIsProcessing(false); }
  };

  const removeJob = async (id) => { 
    if (user) await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'jobs', id)); 
  };

  const resetAll = async () => { 
    if (user && confirm("모든 데이터를 삭제하시겠습니까?")) { 
      const batch = writeBatch(db); 
      jobs.forEach(j => batch.delete(doc(db, 'artifacts', appId, 'users', user.uid, 'jobs', j.id))); 
      await batch.commit(); 
      setRouteInsight("");
      setIsInsightOpen(false);
    } 
  };

  const generateRouteInsight = async () => {
    if (processedGroups.length === 0) return;
    setIsGeneratingInsight(true);
    setIsInsightOpen(true);
    try {
      const summaryText = processedGroups.map(g => `${g.suburb} (${g.items.length} jobs)`).join(' -> ');
      const prompt = `당신은 빅토리아주 물류 전문가입니다. 다음 경로를 분석하여 오늘의 운송 전략을 한국어로 요약해 주세요. 경로: ${summaryText} 출발지: Box Hill North 도착지 부근: ${homeSuburb || "미설정"}.`;
      const result = await fetchGemini({ contents: [{ parts: [{ text: prompt }] }] });
      setRouteInsight(result.candidates?.[0]?.content?.parts?.[0]?.text || "인사이트를 생성할 수 없습니다.");
    } catch (error) { setRouteInsight("AI 분석 중 오류가 발생했습니다."); } finally { setIsGeneratingInsight(false); }
  };

  const draftDeliveryMessage = async (job) => {
    setActiveDraft({ job, text: "AI가 메시지를 작성 중입니다..." });
    try {
      const prompt = `배송 기사로서 ${job.company}(${job.suburb}) 고객에게 보낼 정중하고 전문적인 배송 안내 SMS 문구를 한국어로 작성해 주세요.`;
      const result = await fetchGemini({ contents: [{ parts: [{ text: prompt }] }] });
      setActiveDraft({ job, text: result.candidates?.[0]?.content?.parts?.[0]?.text || "작성 불가." });
    } catch (error) { setActiveDraft({ job, text: "오류 발생." }); }
  };

  // --- 지도 컴포넌트 ---
  const RouteMap = () => {
    const depot = suburbDataMap["Box Hill North"];
    const home = homeSuburb ? getSuburbInfo(homeSuburb) : null;
    return (
      <div className="relative w-full aspect-[4/3] bg-slate-50 border border-slate-200 rounded-[2.5rem] overflow-hidden shadow-inner">
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>
        <svg viewBox="0 0 100 100" className="w-full h-full p-12">
          {processedGroups.length > 0 && (
            <>
              <line x1={depot.x} y1={depot.y} x2={processedGroups[0].coords.x} y2={processedGroups[0].coords.y} stroke="#cbd5e1" strokeWidth="0.6" strokeDasharray="2" />
              {processedGroups.map((g, i) => i === processedGroups.length - 1 ? null : <line key={i} x1={g.coords.x} y1={g.coords.y} x2={processedGroups[i+1].coords.x} y2={processedGroups[i+1].coords.y} stroke="#6366f1" strokeWidth="1" strokeLinecap="round" />)}
              {home && <line x1={processedGroups[processedGroups.length-1].coords.x} y1={processedGroups[processedGroups.length-1].coords.y} x2={home.x} y2={home.y} stroke="#10b981" strokeWidth="0.8" strokeDasharray="3" />}
            </>
          )}
          <circle cx={depot.x} cy={depot.y} r="3" fill="#1e293b" />
          <text x={depot.x} y={depot.y - 5} textAnchor="middle" fontSize="3" fontWeight="900" fill="#1e293b">DEPOT</text>
          {processedGroups.map((group, i) => (
            <g key={i} className="cursor-pointer group/marker" onClick={() => setSelectedMapGroup(group)}>
              <circle cx={group.coords.x} cy={group.coords.y} r="2.5" fill="#6366f1" className="animate-pulse" />
              <rect x={group.coords.x - 9} y={group.coords.y - 6} width="18" height="10" rx="2.5" fill="#6366f1" className="shadow-lg group-hover/marker:fill-indigo-800 transition-colors" />
              <text x={group.coords.x} y={group.coords.y + 1} textAnchor="middle" fontSize="3.2" fontWeight="900" fill="white">
                {(group.items[0]?.wotNo || "").replace('WOT', '')}
              </text>
              <text x={group.coords.x} y={group.coords.y + 8} textAnchor="middle" fontSize="2.5" fontWeight="black" fill="#475569" className="uppercase">{group.suburb}</text>
            </g>
          ))}
          {home && <g><circle cx={home.x} cy={home.y} r="3" fill="#10b981" /><text x={home.x} y={home.y - 5} textAnchor="middle" fontSize="3" fontWeight="900" fill="#10b981">HOME</text></g>}
        </svg>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans print:bg-white antialiased">
      <nav className="no-print sticky top-0 bg-white/80 backdrop-blur-md border-b border-slate-200 z-50 px-6 py-4 flex justify-between items-center shadow-sm">
        <div className="flex items-center gap-4">
          <div className="bg-indigo-600 p-2.5 rounded-2xl shadow-lg"><Truck className="w-6 h-6 text-white" /></div>
          <div><h1 className="text-xl font-black tracking-tight text-slate-900 uppercase italic">VIC ROUTING <span className="text-indigo-600 font-extrabold">PRO</span></h1><p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mt-0.5">Sequential Logi-Optimizer</p></div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={resetAll} className="p-2.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-2xl transition-all"><RotateCcw className="w-5 h-5" /></button>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto p-4 md:p-10">
        <div className="no-print grid grid-cols-1 lg:grid-cols-3 gap-8 mb-10">
          <div className="bg-white rounded-[2.5rem] shadow-sm border border-slate-200 p-8 hover:shadow-md transition-all">
            <h2 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2"><Home className="w-4 h-4" /> Destination Point</h2>
            <div className="relative">
              <input type="text" placeholder="Suburb (e.g. Clayton)" value={homeSuburb} onChange={(e) => {setHomeSuburb(e.target.value); saveHomeSuburb(e.target.value);}} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-sm focus:ring-2 focus:ring-indigo-500/20 outline-none font-bold" />
              <Save className="absolute right-5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
            </div>
          </div>

          <div className="bg-white rounded-[2.5rem] shadow-sm border border-slate-200 p-8 flex items-center gap-4 relative group cursor-pointer hover:border-emerald-400 transition-all">
            <input type="file" onChange={handleFileUpload} capture="environment" className="absolute inset-0 opacity-0 cursor-pointer z-10" accept="image/*" />
            <div className="bg-emerald-50 p-5 rounded-2xl"><Camera className="w-8 h-8 text-emerald-600" /></div>
            <div><p className="text-sm font-black text-slate-800 uppercase leading-none">Photo Job List</p><p className="text-[10px] text-slate-400 font-bold mt-2 uppercase tracking-tighter">{uploadStatus || "Scan invoice to optimize"}</p></div>
          </div>

          <div className="bg-white rounded-[2.5rem] shadow-sm border border-slate-200 p-8 flex flex-col justify-between">
            <div className="flex justify-between items-center mb-2">
              <div className="flex gap-6">
                <div className="text-center"><p className="text-[10px] text-slate-400 font-black uppercase">Jobs</p><p className="text-3xl font-black">{jobs.length}</p></div>
                <div className="text-center px-6 border-l border-slate-100"><p className="text-[10px] text-slate-400 font-black uppercase">Groups</p><p className="text-3xl font-black text-indigo-600">{processedGroups.length}</p></div>
              </div>
              <button onClick={() => window.print()} disabled={jobs.length === 0} className="bg-slate-900 text-white p-4 rounded-2xl hover:bg-slate-800 shadow-xl"><Printer className="w-5 h-5" /></button>
            </div>
            <button onClick={generateRouteInsight} disabled={jobs.length === 0 || isGeneratingInsight} className="w-full bg-indigo-600 text-white py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-indigo-700 shadow-md">
              {isGeneratingInsight ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} AI Route Insight
            </button>
          </div>
        </div>

        {isInsightOpen && (
          <div className="no-print mb-8 bg-indigo-900 text-white rounded-[2rem] p-8 shadow-2xl relative overflow-hidden animate-in slide-in-from-top-4">
            <div className="absolute top-0 right-0 p-8 opacity-10"><Sparkles className="w-32 h-32" /></div>
            <div className="relative z-10 flex justify-between items-start mb-4">
              <h3 className="text-xl font-black flex items-center gap-2 uppercase italic tracking-tighter">✨ AI Route Strategy</h3>
              <button onClick={() => setIsInsightOpen(false)} className="p-2 hover:bg-white/10 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <div className="relative z-10 text-sm leading-relaxed text-indigo-50 font-medium whitespace-pre-line bg-white/5 p-6 rounded-2xl border border-white/10">
              {isGeneratingInsight ? "최적의 동선을 분석 중입니다..." : routeInsight}
            </div>
          </div>
        )}

        <section id="printable-area" className="bg-white rounded-[3rem] shadow-sm border border-slate-200 overflow-hidden print:border-none print:shadow-none transition-all">
          <div className="no-print flex border-b border-slate-100 p-3 gap-3 bg-slate-50/30">
            <button onClick={() => setViewMode('list')} className={`flex-1 py-4 rounded-[1.5rem] font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all ${viewMode === 'list' ? 'bg-white shadow-md text-indigo-600' : 'text-slate-400 hover:bg-white/50'}`}><List className="w-4 h-4" /> Sequence List</button>
            <button onClick={() => setViewMode('map')} className={`flex-1 py-4 rounded-[1.5rem] font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all ${viewMode === 'map' ? 'bg-white shadow-md text-indigo-600' : 'text-slate-400 hover:bg-white/50'}`}><MapIcon className="w-4 h-4" /> Route Map</button>
          </div>

          {viewMode === 'list' ? (
            <div className="divide-y divide-slate-100">
              {processedGroups.length === 0 ? (
                <div className="p-32 text-center text-slate-200"><Truck className="w-24 h-24 mx-auto mb-6 opacity-10" /><p className="font-black text-slate-300 text-xl uppercase">No Jobs to Route</p></div>
              ) : (
                processedGroups.map((group, gIdx) => (
                  <div key={group.groupId} className="page-break-avoid">
                    <div className="bg-slate-50/50 px-10 py-8 flex items-center justify-between border-l-8 border-indigo-600">
                      <div className="flex items-center gap-6">
                        <div className="bg-slate-900 text-white w-16 h-16 rounded-[1.25rem] flex items-center justify-center font-black text-2xl shadow-lg">{group.groupId.split(' ')[1]}</div>
                        <div>
                          <h3 className="font-black text-2xl text-slate-900 uppercase tracking-tight">{group.suburb}</h3>
                          <div className="flex items-center gap-4 mt-2">
                             <span className="text-[10px] bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-black uppercase tracking-widest">Route Area</span>
                             <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest flex items-center gap-1"><ArrowRight className="w-3 h-3" /> Sequential Strategy</span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <table className="w-full text-left">
                      <tbody className="divide-y divide-slate-50">
                        {group.items.map((job, idx) => (
                          <tr key={job.id} className="hover:bg-indigo-50/30 transition-all group">
                            <td className="px-10 py-8 font-black text-slate-200 text-xl w-24 text-center">{idx + 1}</td>
                            <td className="px-10 py-8">
                              <p className="text-2xl font-black text-slate-900 tracking-tighter">{job.jobNo}</p>
                              <p className="text-[11px] font-black text-indigo-500 font-mono mt-1.5 uppercase bg-indigo-50 px-2 py-0.5 rounded inline-block">WOT: {job.wotNo}</p>
                            </td>
                            <td className="px-10 py-8"><p className="font-black text-slate-700 text-lg group-hover:text-indigo-600 transition-colors">{job.company}</p></td>
                            <td className="px-10 py-8 text-right no-print opacity-0 group-hover:opacity-100 transition-opacity flex justify-end gap-3">
                              <button onClick={() => draftDeliveryMessage(job)} className="p-3.5 bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white rounded-2xl transition-all"><MessageSquare className="w-5 h-5" /></button>
                              <button onClick={() => removeJob(job.id)} className="p-3.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-2xl transition-all"><Trash2 className="w-5 h-5" /></button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="p-10"><RouteMap /></div>
          )}
        </section>
      </main>

      {/* 지도 상세 팝업 */}
      {selectedMapGroup && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[200] flex items-center justify-center p-6 no-print">
          <div className="bg-white rounded-[3.5rem] shadow-2xl max-w-2xl w-full overflow-hidden border-8 border-slate-900 animate-in zoom-in-95 duration-200">
            <div className="bg-slate-900 p-10 text-white flex justify-between items-center">
              <div className="flex items-center gap-6">
                <div className="bg-indigo-600 w-16 h-16 rounded-2xl flex items-center justify-center font-black text-3xl shadow-lg">{selectedMapGroup.groupId.split(' ')[1]}</div>
                <div><h3 className="text-3xl font-black uppercase tracking-tight">{selectedMapGroup.suburb}</h3><p className="text-xs text-slate-400 font-bold uppercase mt-1">{selectedMapGroup.items.length} Job(s) in this Area</p></div>
              </div>
              <button onClick={() => setSelectedMapGroup(null)} className="p-3 hover:bg-white/10 rounded-full"><X className="w-8 h-8" /></button>
            </div>
            <div className="p-10 max-h-[60vh] overflow-y-auto space-y-4">
              {selectedMapGroup.items.map((item, i) => (
                <div key={i} className="bg-slate-50 p-8 rounded-[2.5rem] border border-slate-100 flex justify-between items-center group hover:border-indigo-300 transition-all">
                   <div><p className="text-xs font-black text-indigo-500 uppercase mb-1.5">Job: {item.jobNo}</p><p className="text-2xl font-black text-slate-900 tracking-tight">{item.wotNo}</p><p className="text-sm font-bold text-slate-500 mt-1 uppercase">{item.company}</p></div>
                   <button onClick={() => { setSelectedMapGroup(null); draftDeliveryMessage(item); }} className="p-5 bg-white shadow-md rounded-2xl text-indigo-600 hover:bg-indigo-600 hover:text-white transition-all"><MessageSquare className="w-6 h-6" /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* AI 배송 메시지 초안 모달 */}
      {activeDraft && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[210] flex items-center justify-center p-6 no-print">
          <div className="bg-white rounded-[3rem] shadow-2xl max-w-lg w-full overflow-hidden border border-white/20">
            <div className="bg-indigo-600 p-8 text-white flex justify-between items-start">
              <div><h3 className="text-xl font-black flex items-center gap-2 uppercase italic tracking-tighter"><Sparkles className="w-5 h-5 text-indigo-200" /> ✨ AI Message Draft</h3><p className="text-xs text-indigo-100 font-bold mt-1">Job: {activeDraft.job.jobNo} | {activeDraft.job.company}</p></div>
              <button onClick={() => setActiveDraft(null)} className="p-2 hover:bg-white/10 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-10 text-center">
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 font-medium text-slate-700 text-sm whitespace-pre-line min-h-[150px] text-left">
                {activeDraft.text}
              </div>
              <div className="mt-6 flex gap-3">
                <button onClick={() => { const el = document.createElement('textarea'); el.value = activeDraft.text; document.body.appendChild(el); el.select(); document.execCommand('copy'); document.body.removeChild(el); }} className="flex-1 bg-slate-900 text-white py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all">Copy Text</button>
                <button onClick={() => draftDeliveryMessage(activeDraft.job)} className="flex-1 border border-indigo-200 text-indigo-600 py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-indigo-50 transition-all">Regenerate</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 분석 중 오버레이 */}
      {isProcessing && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xl z-[100] flex items-center justify-center p-6 no-print">
          <div className="bg-white p-16 rounded-[4rem] shadow-2xl text-center max-w-sm w-full"><Loader2 className="w-20 h-20 animate-spin text-indigo-600 mx-auto mb-8" /><h3 className="text-2xl font-black uppercase tracking-tight">AI Routing...</h3><p className="text-slate-400 text-sm font-bold mt-2 uppercase tracking-widest">최적의 경로를 계산 중입니다</p></div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700;900&display=swap');
        body { font-family: 'Inter', sans-serif; }
        @media print {
          @page { margin: 1cm; size: A4 portrait; }
          .no-print { display: none !important; }
          #printable-area { display: block !important; border: none !important; }
          tr { page-break-inside: avoid; }
          h1, h2, h3, p, td, th { color: black !important; }
        }
        ::-webkit-scrollbar { width: 8px; }
        ::-webkit-scrollbar-thumb { background: #e2e8f0; border-radius: 20px; }
      `}} />
    </div>
  );
};

export default App;