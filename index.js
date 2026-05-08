// Configuration
const UPDATE_INTERVAL = 15000; // 15 seconds
const MAX_POSITIONS = 15;

// State
let positions = []; // Array of {lat, lng, time}
let autoCenter = true;
let isProgrammaticMove = false;

// Map elements
let map;
let marker;
let polyline;

// DOM Elements
const latVal = document.getElementById('lat-val');
const lngVal = document.getElementById('lng-val');
const speedVal = document.getElementById('speed-val');
const trackedVal = document.getElementById('tracked-val');
const locationName = document.getElementById('location-name');
const crewCount = document.getElementById('crew-count');
const crewList = document.getElementById('crew-list');
const refreshBtn = document.getElementById('manual-refresh-btn');

const themeToggleBtn = document.getElementById('theme-toggle');
const toastContainer = document.getElementById('toast-container');

// --- Theme Management --- //
function initTheme() {
    const savedTheme = localStorage.getItem('iss_dashboard_theme') || 'dark';
    if (savedTheme === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
    }
    
    themeToggleBtn.addEventListener('click', () => {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        if (currentTheme === 'light') {
            document.documentElement.removeAttribute('data-theme');
            localStorage.setItem('iss_dashboard_theme', 'dark');
        } else {
            document.documentElement.setAttribute('data-theme', 'light');
            localStorage.setItem('iss_dashboard_theme', 'light');
        }
        
        // Update charts if they exist
        if (speedChartInstance) {
            const isLight = document.documentElement.getAttribute('data-theme') === 'light';
            speedChartInstance.options.scales.x.ticks.color = isLight ? '#475569' : '#94a3b8';
            speedChartInstance.options.scales.y.ticks.color = isLight ? '#475569' : '#94a3b8';
            speedChartInstance.update();
        }
        if (newsChartInstance) {
            const isLight = document.documentElement.getAttribute('data-theme') === 'light';
            newsChartInstance.options.plugins.legend.labels.color = isLight ? '#0f172a' : '#f8fafc';
            newsChartInstance.update();
        }
    });
}

// --- Toast Notifications --- //
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icon = type === 'success' 
        ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--success)"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`
        : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--error)"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
        
    toast.innerHTML = `${icon} <span>${message}</span>`;
    toastContainer.appendChild(toast);
    
    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function initMap() {
    map = L.map('map', {
        center: [0, 0],
        zoom: 3,
        zoomControl: false
    });
    
    // Add zoom control to bottom right
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    
    // Tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 10
    }).addTo(map);
    
    // Custom ISS Icon
    const issIcon = L.icon({
        iconUrl: 'iss_icon.png',
        iconSize: [64, 64],
        iconAnchor: [32, 32],
        className: 'iss-marker'
    });
    
    marker = L.marker([0, 0], {icon: issIcon, zIndexOffset: 1000}).addTo(map);
    marker.bindTooltip("<b>Loading Location...</b>", { direction: 'top', offset: [0, -32], opacity: 0.9 });
    
    // Polyline for trajectory
    polyline = L.polyline([], {
        color: '#38bdf8', 
        weight: 4,
        opacity: 0.8,
        dashArray: '10, 10',
        lineCap: 'round'
    }).addTo(map);
    
    // Listen for user interaction to disable auto-center
    map.on('dragstart', () => {
        if (!isProgrammaticMove) {
            autoCenter = false;
        }
    });
    
    // Listen for double click or click to re-enable auto-center
    // We'll create a custom button for re-centering for better UX
    createCenterButton();
}

function createCenterButton() {
    const CenterControl = L.Control.extend({
        options: { position: 'topright' },
        onAdd: function() {
            const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control leaflet-control-custom');
            container.style.backgroundColor = 'var(--card-bg)';
            container.style.backdropFilter = 'var(--glass-blur)';
            container.style.border = '1px solid var(--border-color)';
            container.style.cursor = 'pointer';
            container.style.padding = '8px';
            container.style.borderRadius = '8px';
            container.style.color = 'var(--accent)';
            container.title = 'Re-center on ISS';
            container.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="3"></circle></svg>';
            
            container.onclick = function(e) {
                e.stopPropagation();
                autoCenter = true;
                if (positions.length > 0) {
                    const lastPos = positions[positions.length - 1];
                    isProgrammaticMove = true;
                    map.setView([lastPos.lat, lastPos.lng], map.getZoom(), { animate: true });
                    setTimeout(() => { isProgrammaticMove = false; }, 500);
                }
            }
            return container;
        }
    });
    map.addControl(new CenterControl());
}

// Math logic for speed
function deg2rad(deg) {
    return deg * (Math.PI / 180);
}

function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Earth radius in km
    const dLat = deg2rad(lat2 - lat1);
    const dLon = deg2rad(lon2 - lon1);
    
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
              
    const c = 2 * Math.asin(Math.sqrt(a));
    return R * c; // Distance in km
}

async function getLocationName(lat, lng) {
    try {
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=10`);
        const data = await response.json();
        
        if (data.error) {
            return "Over the Ocean 🌊";
        }
        
        const name = data.address.city || 
                     data.address.town || 
                     data.address.village || 
                     data.address.state || 
                     data.address.country || 
                     data.name || 
                     "Unknown Location";
                     
        const countryCode = data.address.country_code ? data.address.country_code.toUpperCase() : '';
        return countryCode ? `${name}, ${countryCode}` : name;
        
    } catch (error) {
        return "Over the Ocean 🌊";
    }
}

function fetchJSONP(url) {
    return new Promise((resolve, reject) => {
        const callbackName = 'jsonp_callback_' + Math.round(100000 * Math.random());
        window[callbackName] = function(data) {
            delete window[callbackName];
            document.body.removeChild(script);
            resolve(data);
        };

        const script = document.createElement('script');
        script.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'callback=' + callbackName;
        script.onerror = function() {
            delete window[callbackName];
            document.body.removeChild(script);
            reject(new Error('JSONP failed'));
        };
        document.body.appendChild(script);
    });
}

async function fetchISSLocation() {
    refreshBtn.classList.add('spinning');
    latVal.classList.add('skeleton');
    lngVal.classList.add('skeleton');
    speedVal.classList.add('skeleton');
    locationName.classList.add('skeleton');
    
    try {
        // Use wheretheiss.at for native HTTPS/CORS support
        const response = await fetch('https://api.wheretheiss.at/v1/satellites/25544');
        if (!response.ok) throw new Error("API Error");
        const data = await response.json();
        
        const lat = parseFloat(data.latitude);
        const lng = parseFloat(data.longitude);
        const now = Date.now();
        
        // Update DOM
        latVal.classList.remove('skeleton');
        lngVal.classList.remove('skeleton');
        latVal.textContent = lat.toFixed(4) + '°';
        lngVal.textContent = lng.toFixed(4) + '°';
        
        // Calculate Speed
        if (positions.length > 0) {
            const lastPos = positions[positions.length - 1];
            const dist = calculateHaversineDistance(lastPos.lat, lastPos.lng, lat, lng);
            const dtSeconds = (now - lastPos.time) / 1000;
            
            // Only update speed if there's a reasonable time gap to avoid NaN or infinity
            if (dtSeconds > 1) {
                const speed = dist / (dtSeconds / 3600);
                speedVal.textContent = `${Math.round(speed).toLocaleString()} km/h`;
            }
        } else {
            // First run, approximate ISS speed
            speedVal.textContent = "27,600 km/h (avg)";
        }
        
        // Add to positions
        positions.push({lat, lng, time: now});
        if (positions.length > MAX_POSITIONS) {
            positions.shift();
        }
        
        trackedVal.textContent = `${positions.length} / ${MAX_POSITIONS}`;
        
        // Update Map
        marker.setLatLng([lat, lng]);
        polyline.setLatLngs(positions.map(p => [p.lat, p.lng]));
        
        if (autoCenter) {
            isProgrammaticMove = true;
            map.setView([lat, lng], map.getZoom(), { animate: true, duration: 0.5 });
            setTimeout(() => { isProgrammaticMove = false; }, 600);
        }
        
        // Geocode
        locationName.textContent = "Detecting...";
        const loc = await getLocationName(lat, lng);
        locationName.classList.remove('skeleton');
        locationName.textContent = loc;
        
        speedVal.classList.remove('skeleton');
        
        // Update Chart
        const currentSpeed = speedVal.textContent.replace(/[^0-9]/g, '');
        updateSpeedChart(currentSpeed ? parseInt(currentSpeed) : 27600, now);
        
        // Update Map Tooltip
        marker.setTooltipContent(`<b>ISS Position</b><br>Lat: ${lat.toFixed(4)}°<br>Lng: ${lng.toFixed(4)}°<br>Place: ${loc}`);
        
    } catch (err) {
        console.error("Failed to fetch ISS data:", err);
        latVal.classList.remove('skeleton');
        lngVal.classList.remove('skeleton');
        speedVal.classList.remove('skeleton');
        locationName.classList.remove('skeleton');
        locationName.textContent = "Data unavailable";
        showToast('Connection Error: ISS Tracker Data', 'error');
    } finally {
        refreshBtn.classList.remove('spinning');
    }
}

async function fetchCrew() {
    try {
        // Proxy the HTTP request through a CORS-enabled HTTPS proxy to prevent Mixed Content blocking
        const response = await fetch('https://api.allorigins.win/raw?url=http://api.open-notify.org/astros.json');
        if (!response.ok) throw new Error("API Error");
        const data = await response.json();
        
        if (data.message !== "success") throw new Error("API Error");
        
        // The API returns all people in space. Filter by ISS if needed
        const issCrew = data.people.filter(p => p.craft === 'ISS');
        
        crewCount.textContent = issCrew.length;
        
        crewList.innerHTML = '';
        issCrew.forEach(person => {
            const li = document.createElement('li');
            li.textContent = person.name;
            crewList.appendChild(li);
        });
        
    } catch (err) {
        console.error("Failed to fetch crew:", err);
        crewList.innerHTML = '<li class="loading-text">Failed to load crew</li>';
    }
}

// --- Data Visualizations --- //
let speedChartInstance = null;
const speedChartLabels = [];
const speedChartData = [];

let newsChartInstance = null;
let rawNewsData = {};

function initCharts() {
    Chart.defaults.color = '#94a3b8';
    Chart.defaults.font.family = 'Inter';
    
    // Speed Line Chart
    const ctxSpeed = document.getElementById('speedChart').getContext('2d');
    speedChartInstance = new Chart(ctxSpeed, {
        type: 'line',
        data: {
            labels: speedChartLabels,
            datasets: [{
                label: 'Speed (km/h)',
                data: speedChartData,
                borderColor: '#38bdf8',
                backgroundColor: 'rgba(56, 189, 248, 0.1)',
                borderWidth: 2,
                pointBackgroundColor: '#0ea5e9',
                pointRadius: 3,
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    backgroundColor: 'rgba(30, 41, 59, 0.9)',
                    titleColor: '#38bdf8'
                }
            },
            scales: {
                y: {
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    title: { display: true, text: 'km/h' }
                },
                x: {
                    grid: { display: false },
                    ticks: { maxTicksLimit: 8 }
                }
            }
        }
    });
}

function renderNewsChart(dataObj) {
    rawNewsData = dataObj;
    const categories = Object.keys(dataObj);
    const counts = categories.map(cat => dataObj[cat].length);
    const bgColors = ['#38bdf8', '#818cf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#f87171', '#fb7185', '#c084fc', '#2dd4bf'];
    
    if (newsChartInstance) {
        newsChartInstance.data.labels = categories;
        newsChartInstance.data.datasets[0].data = counts;
        newsChartInstance.update();
        return;
    }
    
    const ctxNews = document.getElementById('newsChart').getContext('2d');
    newsChartInstance = new Chart(ctxNews, {
        type: 'doughnut',
        data: {
            labels: categories,
            datasets: [{
                data: counts,
                backgroundColor: bgColors.slice(0, categories.length),
                borderWidth: 0,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '65%',
            plugins: {
                legend: {
                    position: 'right',
                    labels: { color: '#f8fafc', padding: 15 }
                }
            },
            onClick: (event, elements) => {
                if (elements.length > 0) {
                    const idx = elements[0].index;
                    const selectedCat = categories[idx];
                    allNewsArticles = rawNewsData[selectedCat].slice(0, 10);
                    document.querySelector('.news-header-container h2').textContent = selectedCat + ' News';
                    initializeNewsCards();
                    updateNewsDisplay();
                }
            }
        }
    });
}

function updateSpeedChart(speed, timestamp) {
    const timeLabel = new Date(timestamp).toLocaleTimeString('en-US', { hour12: false });
    speedChartLabels.push(timeLabel);
    speedChartData.push(speed);
    
    if (speedChartLabels.length > 30) {
        speedChartLabels.shift();
        speedChartData.shift();
    }
    if (speedChartInstance) speedChartInstance.update();
}

// Initialization
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initMap();
    initCharts();
    fetchCrew();
    fetchISSLocation();
    
    // Set intervals
    setInterval(fetchISSLocation, UPDATE_INTERVAL);
    
    // Optional: Refresh crew less frequently
    setInterval(fetchCrew, 60 * 60 * 1000); // Every hour
    
    // Manual refresh
    refreshBtn.addEventListener('click', fetchISSLocation);
    
    // News setup
    newsSearch.addEventListener('input', updateNewsDisplay);
    newsSort.addEventListener('change', updateNewsDisplay);
    refreshNewsBtn.addEventListener('click', () => fetchNews(true));
    
    fetchNews();
});

// --- News Dashboard Logic --- //
const NEWS_CACHE_KEY = 'iss_dashboard_news';
const CACHE_DURATION_MS = 15 * 60 * 1000;
let allNewsArticles = [];

const newsLoading = document.getElementById('news-loading');
const newsError = document.getElementById('news-error');
const newsList = document.getElementById('news-list');
const newsSearch = document.getElementById('news-search');
const newsSort = document.getElementById('news-sort');
const refreshNewsBtn = document.getElementById('refresh-news-btn');

async function fetchNews(force = false) {
    if (force) {
        localStorage.removeItem(NEWS_CACHE_KEY);
    }
    
    newsLoading.style.display = 'flex';
    newsError.style.display = 'none';
    if (!force) newsList.innerHTML = ''; // Keep existing if force refreshing just in case
    refreshNewsBtn.classList.add('spinning');
    
    try {
        const cachedData = localStorage.getItem(NEWS_CACHE_KEY);
        let data;
        
        if (cachedData) {
            const parsed = JSON.parse(cachedData);
            if (Date.now() - parsed.timestamp < CACHE_DURATION_MS) {
                data = parsed.data;
            }
        }
        
        if (!data) {
            newsList.innerHTML = Array(5).fill('<div class="news-item skeleton"></div>').join('');
            const response = await fetch('https://ok.surf/api/v1/cors/news-feed');
            if (!response.ok) throw new Error("Network response was not ok");
            data = await response.json();
            
            localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify({
                timestamp: Date.now(),
                data: data
            }));
            
            if (force) showToast('News Refreshed', 'success');
        }
        
        const categoryArticles = data["Technology"] || data["Business"] || Object.values(data)[0] || [];
        allNewsArticles = categoryArticles.slice(0, 10);
        
        renderNewsChart(data);
        
        initializeNewsCards();
        updateNewsDisplay();
        
    } catch (err) {
        console.error("Failed to fetch news:", err);
        showToast('Connection Error: News Feed', 'error');
        newsList.innerHTML = `
            <div class="error-state">
                <p>Failed to load news articles.</p>
                <button class="retry-btn" onclick="fetchNews(true)">Retry</button>
            </div>
        `;
    } finally {
        newsLoading.style.display = 'none';
        refreshNewsBtn.classList.remove('spinning');
    }
}

function initializeNewsCards() {
    newsList.innerHTML = '';
    
    allNewsArticles.forEach((article, index) => {
        const item = document.createElement('div');
        item.className = 'news-item hidden'; // start hidden to animate in
        item.dataset.index = index;
        item.dataset.title = article.title.toLowerCase();
        item.dataset.source = article.source || 'Unknown';
        
        const imgSrc = article.og || 'https://via.placeholder.com/400x200?text=No+Image';
        const sourceIcon = article.source_icon ? `<img src="${article.source_icon}" class="news-source-icon" alt="${article.source}" onerror="this.style.display='none'">` : '';
        
        item.innerHTML = `
            <img src="${imgSrc}" class="news-img" alt="Article image" loading="lazy" onerror="this.src='https://via.placeholder.com/400x200?text=Image+Not+Found'">
            <div class="news-content">
                <h3 class="news-title">${article.title}</h3>
                <div class="news-meta">
                    ${sourceIcon}
                    <span>${article.source || 'Unknown Source'}</span>
                </div>
                <a href="${article.link}" target="_blank" rel="noopener noreferrer" class="read-more-btn">Read More →</a>
            </div>
        `;
        newsList.appendChild(item);
    });
}

function updateNewsDisplay() {
    const searchTerm = newsSearch.value.toLowerCase();
    const sortVal = newsSort.value;
    const items = Array.from(newsList.querySelectorAll('.news-item'));
    
    items.sort((a, b) => {
        if (sortVal === 'asc') {
            return a.dataset.source.localeCompare(b.dataset.source);
        } else if (sortVal === 'desc') {
            return b.dataset.source.localeCompare(a.dataset.source);
        } else {
            return parseInt(a.dataset.index) - parseInt(b.dataset.index);
        }
    });
    
    let visibleCount = 0;
    
    items.forEach((item, index) => {
        item.style.order = index;
        const matchesSearch = item.dataset.title.includes(searchTerm);
        
        if (matchesSearch && visibleCount < 5) {
            // small delay to ensure CSS transition triggers properly when order changes
            setTimeout(() => item.classList.remove('hidden'), 50);
            visibleCount++;
        } else {
            item.classList.add('hidden');
        }
    });
}

// --- AI Chatbot Logic --- //
// Note: In a vanilla HTML/JS environment, the browser cannot read .env files natively.
// You will need a bundler (like Vite) or a backend server to inject this value.
const HF_TOKEN = typeof process !== 'undefined' ? process.env.HF_TOKEN : 'YOUR_HF_TOKEN_HERE';
const CHAT_STORAGE_KEY = 'iss_dashboard_chat';
const MAX_MESSAGES = 30;

const chatbotToggle = document.getElementById('chatbot-toggle');
const chatbotWindow = document.getElementById('chatbot-window');
const chatbotClear = document.getElementById('chatbot-clear-btn');
const chatbotMessages = document.getElementById('chatbot-messages');
const chatbotInput = document.getElementById('chatbot-input');
const chatbotSend = document.getElementById('chatbot-send-btn');
const chatbotTyping = document.getElementById('chatbot-typing');

let chatHistory = [];

function initChat() {
    const saved = localStorage.getItem(CHAT_STORAGE_KEY);
    if (saved) {
        chatHistory = JSON.parse(saved);
        renderChatHistory();
    } else {
        // Initial greeting
        addMessage('ai', 'Hello! I am your Dashboard Assistant. Ask me anything about the ISS or the current news!');
    }
}

function saveChat() {
    // Keep only last 30 messages
    if (chatHistory.length > MAX_MESSAGES) {
        chatHistory = chatHistory.slice(chatHistory.length - MAX_MESSAGES);
    }
    localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chatHistory));
}

function renderChatHistory() {
    chatbotMessages.innerHTML = '';
    chatHistory.forEach(msg => {
        const div = document.createElement('div');
        div.className = `chat-msg ${msg.role}`;
        div.textContent = msg.content;
        chatbotMessages.appendChild(div);
    });
    scrollToBottom();
}

function addMessage(role, content) {
    chatHistory.push({ role, content });
    saveChat();
    
    const div = document.createElement('div');
    div.className = `chat-msg ${role}`;
    div.textContent = content;
    chatbotMessages.appendChild(div);
    scrollToBottom();
}

function scrollToBottom() {
    // small timeout to allow layout to settle
    setTimeout(() => {
        chatbotMessages.scrollTop = chatbotMessages.scrollHeight;
    }, 50);
}

function getContextString() {
    const lat = latVal.textContent;
    const lng = lngVal.textContent;
    const speed = speedVal.textContent;
    const loc = locationName.textContent;
    
    // Up to 5 news articles
    const topNews = allNewsArticles.slice(0, 5).map(a => `- ${a.title} (Source: ${a.source})`).join('\n');
    
    return `
Current Dashboard State:
ISS Coordinates: Latitude ${lat}, Longitude ${lng}
ISS Speed: ${speed}
Nearest Location: ${loc}
Top 5 News Articles:
${topNews}
    `.trim();
}

async function handleSendMessage() {
    const text = chatbotInput.value.trim();
    if (!text) return;
    
    chatbotInput.value = '';
    addMessage('user', text);
    
    chatbotTyping.classList.remove('hidden');
    scrollToBottom();
    
    try {
        const systemPrompt = "You are a Dashboard Assistant. You can ONLY answer questions using the provided Context. If the answer is not in the Context, say 'I only have access to current dashboard data.' Do not use outside knowledge or guess.";
        const contextStr = getContextString();
        
        const apiMessages = [
            { role: 'system', content: systemPrompt + '\n\nContext:\n' + contextStr }
        ];
        
        // Convert history for API, omitting local 'error' role
        const apiHistory = chatHistory.slice(-10)
            .filter(msg => msg.role !== 'error')
            .map(msg => ({
                role: msg.role === 'ai' ? 'assistant' : 'user',
                content: msg.content
            }));
            
        const payload = {
            model: "Qwen/Qwen2.5-7B-Instruct",
            messages: [...apiMessages, ...apiHistory],
            max_tokens: 500
        };
        
        const response = await fetch('https://router.huggingface.co/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${HF_TOKEN}`
            },
            body: JSON.stringify(payload)
        });
        
        if (!response.ok) {
            throw new Error(`API error: ${response.status}`);
        }
        
        const data = await response.json();
        const reply = data.choices[0].message.content;
        
        addMessage('ai', reply);
        
    } catch (err) {
        console.error("Chat API error:", err);
        addMessage('error', 'Service temporarily unavailable');
    } finally {
        chatbotTyping.classList.add('hidden');
    }
}

// Chatbot Events
chatbotToggle.addEventListener('click', () => {
    chatbotWindow.classList.toggle('hidden');
    if (!chatbotWindow.classList.contains('hidden')) {
        chatbotInput.focus();
        scrollToBottom();
    }
});

chatbotClear.addEventListener('click', () => {
    chatHistory = [];
    localStorage.removeItem(CHAT_STORAGE_KEY);
    renderChatHistory();
    addMessage('ai', 'Chat cleared! How can I help you?');
});

chatbotSend.addEventListener('click', handleSendMessage);
chatbotInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleSendMessage();
});

// Initialize
initChat();
