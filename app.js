// DOM Elements
const fileInput = document.getElementById('csvFileInput');
const fileNameDisplay = document.getElementById('fileName');
const dashboardMain = document.getElementById('dashboardMain');
const loadingIndicator = document.getElementById('loadingIndicator');

// Filter Elements
const elTimeFrom = document.getElementById('timeFrom');
const elTimeTo = document.getElementById('timeTo');
const elViewOptions = document.getElementById('viewOptions');
const elUserOptions = document.getElementById('userOptions');
const elViewSelectLabel = document.getElementById('viewSelectLabel');
const elUserSelectLabel = document.getElementById('userSelectLabel');

// Global Dropdown Handlers
window.toggleDropdown = function(id) {
    const dropdown = document.getElementById(id);
    const isHidden = dropdown.classList.contains('hidden');
    // Close all other dropdowns
    document.querySelectorAll('.select-dropdown').forEach(el => el.classList.add('hidden'));
    
    if (isHidden) {
        dropdown.classList.remove('hidden');
        dropdown.querySelector('.dropdown-search').focus();
    }
};

window.filterOptions = function(containerId, query) {
    const container = document.getElementById(containerId);
    const items = container.querySelectorAll('.option-item');
    const lowerQuery = query.toLowerCase();
    items.forEach(item => {
        const text = item.textContent.toLowerCase();
        if (text.includes(lowerQuery)) {
            item.style.display = 'block';
        } else {
            item.style.display = 'none';
        }
    });
};

document.addEventListener('click', function(e) {
    if (!e.target.closest('.multi-select')) {
        document.querySelectorAll('.select-dropdown').forEach(el => el.classList.add('hidden'));
    }
});

// Global Data
let currentSessions = [];

// KPI Elements
const elTotalSessions = document.getElementById('totalSessions');
const elAvgResponse = document.getElementById('avgResponse');
const elSlowestView = document.getElementById('slowestView');
const elSlowestViewTime = document.getElementById('slowestViewTime');
const elFastestView = document.getElementById('fastestView');
const elFastestViewTime = document.getElementById('fastestViewTime');
const elSlowestSessionsList = document.getElementById('slowestSessionsList');

// Usage KPI Elements
const elTotalUsersKpi = document.getElementById('totalUsersKpi');
const elTotalUsageKpi = document.getElementById('totalUsageKpi');
const elMostUsedViewKpi = document.getElementById('mostUsedViewKpi');
const elMostUsedViewCountKpi = document.getElementById('mostUsedViewCountKpi');
const elAvgSessionsPerUserKpi = document.getElementById('avgSessionsPerUserKpi');
const elTopUsersList = document.getElementById('topUsersList');

// Chart instances
let avgResponseChart = null;
let trendChart = null;
let usageBarChart = null;
let usageTrendChart = null;
let userActivityChart = null;

// Data mode: 'backend' or 'csv'
let dataMode = 'backend';
let allRawRows = []; // Raw CSV rows for CSV mode
let userActivityMode = 'hour'; // 'hour' or 'day'
let responseTrendMode = 'hour'; // 'min', 'hour', or 'day'
let usageTrendMode = 'hour'; // 'min', 'hour', or 'day'

// Pagination state
let slowestPage = 0;
let usersPage = 0;
const SLOWEST_PAGE_SIZE = 5;
const USERS_PAGE_SIZE = 10;
let allSortedSlowest = [];
let allSortedUsers = [];

// Tab Switching Logic
window.switchTab = function(tabName) {
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.add('hidden');
        content.classList.remove('active');
    });
    
    if (tabName === 'response') {
        document.querySelector('.tab-btn[onclick="switchTab(\'response\')"]').classList.add('active');
        document.getElementById('responseTabContent').classList.remove('hidden');
        document.getElementById('responseTabContent').classList.add('active');
    } else {
        document.querySelector('.tab-btn[onclick="switchTab(\'usage\')"]').classList.add('active');
        document.getElementById('usageTabContent').classList.remove('hidden');
        document.getElementById('usageTabContent').classList.add('active');
    }
}

// Initialize Dashboard - Try Backend first, fallback to CSV mode
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const response = await fetch('/api/init');
        if (!response.ok) throw new Error('Backend not available');
        const data = await response.json();
        
        dataMode = 'backend';
        
        // Populate View Options
        elViewOptions.innerHTML = '';
        data.views.sort().forEach(view => {
            const div = document.createElement('div');
            div.className = 'option-item';
            div.innerHTML = `<label><input type="checkbox" value="${view}" class="view-checkbox"> ${view}</label>`;
            elViewOptions.appendChild(div);
        });

        // Populate User Options
        elUserOptions.innerHTML = '';
        data.users.sort().forEach(user => {
            const div = document.createElement('div');
            div.className = 'option-item';
            div.innerHTML = `<label><input type="checkbox" value="${user}" class="user-checkbox"> ${user}</label>`;
            elUserOptions.appendChild(div);
        });

        // Add event listeners to checkboxes
        document.querySelectorAll('.view-checkbox').forEach(cb => cb.addEventListener('change', updateSelectLabelsAndApplyFilters));
        document.querySelectorAll('.user-checkbox').forEach(cb => cb.addEventListener('change', updateSelectLabelsAndApplyFilters));

        // Set Min/Max Times
        if (data.minTime && data.maxTime) {
            elTimeFrom.value = formatDatetimeLocal(data.minTime);
            elTimeTo.value = formatDatetimeLocal(data.maxTime);
        }

        // Fetch initial data
        updateSelectLabelsAndApplyFilters();

    } catch (err) {
        // Backend not available — switch to CSV import mode
        console.log('Backend not available, switching to CSV import mode.');
        dataMode = 'csv';
        document.getElementById('uploadBtn').style.display = 'inline-flex';
        loadingIndicator.classList.add('hidden');
    }
});

// Format Date for datetime-local input (YYYY-MM-DDThh:mm)
function formatDatetimeLocal(date) {
    const d = new Date(date);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
}

// Backend mode: filter and fetch
function updateSelectLabelsAndApplyFilters() {
    const selectedViews = Array.from(document.querySelectorAll('.view-checkbox:checked')).map(cb => cb.value);
    const selectedUsers = Array.from(document.querySelectorAll('.user-checkbox:checked')).map(cb => cb.value);

    elViewSelectLabel.textContent = selectedViews.length > 0 ? `${selectedViews.length} selected` : 'All Views';
    elUserSelectLabel.textContent = selectedUsers.length > 0 ? `${selectedUsers.length} selected` : 'All Users';

    fetchDashboardData(selectedViews, selectedUsers);
}

async function fetchDashboardData(selectedViews, selectedUsers) {
    const fromTime = elTimeFrom.value ? new Date(elTimeFrom.value).getTime() : null;
    const toTime = elTimeTo.value ? new Date(elTimeTo.value).getTime() : null;

    loadingIndicator.classList.remove('hidden');
    dashboardMain.classList.add('hidden');

    try {
        const response = await fetch('/api/sessions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                fromTime: fromTime,
                toTime: toTime,
                views: selectedViews,
                users: selectedUsers
            })
        });
        const sessions = await response.json();
        
        updateDashboard(sessions);
    } catch (err) {
        console.error("Error fetching data:", err);
        alert("Failed to fetch data from backend.");
    }
}

// Event Listeners for Date Filters (backend mode)
elTimeFrom.addEventListener('change', updateSelectLabelsAndApplyFilters);
elTimeTo.addEventListener('change', updateSelectLabelsAndApplyFilters);

// CSV File Import Handler
if (fileInput) {
    fileInput.addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (!file) return;
        fileNameDisplay.textContent = file.name;
        loadingIndicator.classList.remove('hidden');
        dashboardMain.classList.add('hidden');

        Papa.parse(file, {
            header: false,
            skipEmptyLines: true,
            complete: function(results) {
                // Find header row and convert to keyed objects
                const rawRows = results.data;
                if (rawRows.length < 2) return;
                
                const headers = rawRows[0].map(h => h.replace(/^\uFEFF/, '').trim());
                const totalColIdx = headers.indexOf('timings_s.total');
                const expectedCols = headers.length;
                
                // Convert rows to objects, fixing comma-in-number overflow
                allRawRows = [];
                for (let i = 1; i < rawRows.length; i++) {
                    const cols = rawRows[i];
                    if (cols.length < expectedCols) continue;
                    
                    const obj = {};
                    let colOffset = 0;
                    for (let j = 0; j < expectedCols; j++) {
                        if (j === totalColIdx && cols.length > expectedCols) {
                            // Join overflow columns (e.g., "1" + "051.35" → "1051.35")
                            const extraCols = cols.length - expectedCols;
                            const overflowParts = cols.slice(j, j + extraCols + 1);
                            obj[headers[j]] = overflowParts.join('');
                            colOffset = extraCols;
                        } else {
                            obj[headers[j]] = cols[j + colOffset];
                        }
                    }
                    allRawRows.push(obj);
                }
                processCSVData(allRawRows);
            },
            error: function(err) {
                console.error('CSV parse error:', err);
                alert('Failed to parse CSV file.');
                loadingIndicator.classList.add('hidden');
            }
        });
    });
}

function processCSVData(rows) {
    // 1. Clean and map rows
    const cleaned = rows
        .filter(r => {
            const reqId = r['request.id'] || r['request_id'];
            return reqId && !reqId.startsWith('000000-');
        })
        .filter(r => {
            const reqView = r['request.view'] || r['view'];
            return reqView && reqView !== '(empty)';
        })
        .map(r => {
            const tsRaw = (r['@timestamp'] || r['timestamp'] || '').replace(' @ ', ' ');
            const ts = new Date(tsRaw).getTime();
            
            const rawStatus = (r['request.additional_labels.http.status_code'] || '').toString().trim();
            let parsedStatus = 'fail';
            if (rawStatus === '200' || rawStatus === '202') {
                parsedStatus = 'success';
            }
            
            return {
                timestamp: ts,
                request_id: r['request.id'] || r['request_id'],
                trace_id: r['request.trace_id'] || r['trace_id'] || '',
                view: r['request.view'] || r['view'],
                user: r['request.user_email'] || r['user_email'] || 'Unknown User',
                total_time: parseFloat((r['timings_s.total'] || '0').replace(/,/g, '')) || 0,
                status: parsedStatus
            };
        })
        .filter(r => !isNaN(r.timestamp));

    if (cleaned.length === 0 && rows.length > 0) {
        const sampleHeaders = Object.keys(rows[0]).join(', ');
        alert("Failed to extract data. This is usually due to Excel altering column names or date formats.\n\nDetected columns: " + sampleHeaders);
        console.error("Parsed sample row:", rows[0]);
    }

    // 2. Session clustering (Gaps and Islands, 5-second threshold)
    cleaned.sort((a, b) => a.timestamp - b.timestamp);

    const grouped = {};
    cleaned.forEach(r => {
        const key = `${r.user}||${r.view}`;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(r);
    });

    const sessions = [];
    for (const key in grouped) {
        const rows = grouped[key];
        let sessionStart = 0;
        for (let i = 0; i < rows.length; i++) {
            if (i === 0 || (rows[i].timestamp - rows[i-1].timestamp) > 5000) {
                if (i > 0) {
                    // Close previous session
                    const chunk = rows.slice(sessionStart, i);
                    sessions.push(buildSession(chunk));
                }
                sessionStart = i;
            }
        }
        // Close last session
        sessions.push(buildSession(rows.slice(sessionStart)));
    }

    // Populate filters
    const views = [...new Set(sessions.map(s => s.view))].sort();
    const users = [...new Set(sessions.map(s => s.user))].sort();

    elViewOptions.innerHTML = '';
    views.forEach(view => {
        const div = document.createElement('div');
        div.className = 'option-item';
        div.innerHTML = `<label><input type="checkbox" value="${view}" class="view-checkbox"> ${view}</label>`;
        elViewOptions.appendChild(div);
    });

    elUserOptions.innerHTML = '';
    users.forEach(user => {
        const div = document.createElement('div');
        div.className = 'option-item';
        div.innerHTML = `<label><input type="checkbox" value="${user}" class="user-checkbox"> ${user}</label>`;
        elUserOptions.appendChild(div);
    });

    document.querySelectorAll('.view-checkbox').forEach(cb => cb.addEventListener('change', () => applyCSVFilters(sessions)));
    document.querySelectorAll('.user-checkbox').forEach(cb => cb.addEventListener('change', () => applyCSVFilters(sessions)));

    // Set time range
    const timestamps = sessions.map(s => s.timestamp);
    if (timestamps.length > 0) {
        elTimeFrom.value = formatDatetimeLocal(Math.min(...timestamps));
        elTimeTo.value = formatDatetimeLocal(Math.max(...timestamps));
    }

    // Remove old date listeners and re-add for CSV mode
    elTimeFrom.removeEventListener('change', updateSelectLabelsAndApplyFilters);
    elTimeTo.removeEventListener('change', updateSelectLabelsAndApplyFilters);
    elTimeFrom.addEventListener('change', () => applyCSVFilters(sessions));
    elTimeTo.addEventListener('change', () => applyCSVFilters(sessions));
    document.getElementById('minSeconds').addEventListener('change', () => applyCSVFilters(sessions));

    _allCSVSessions = sessions;
    updateDashboard(sessions);
}

function buildSession(chunk) {
    let maxTime = 0, maxReqId = '', maxTraceId = '', maxStatus = 'success';
    chunk.forEach(r => {
        if (r.total_time > maxTime) {
            maxTime = r.total_time;
            maxReqId = r.request_id;
            maxTraceId = r.trace_id;
            maxStatus = r.status;
        }
    });
    return {
        user: chunk[0].user,
        view: chunk[0].view,
        timestamp: chunk[0].timestamp,
        totalTime: maxTime,
        apiCount: chunk.length,
        maxRequestId: maxReqId,
        maxTraceId: maxTraceId,
        maxRequestStatus: maxStatus
    };
}

function applyCSVFilters(allSessions) {
    const selectedViews = Array.from(document.querySelectorAll('.view-checkbox:checked')).map(cb => cb.value);
    const selectedUsers = Array.from(document.querySelectorAll('.user-checkbox:checked')).map(cb => cb.value);
    const fromTime = elTimeFrom.value ? new Date(elTimeFrom.value).getTime() : null;
    const toTime = elTimeTo.value ? new Date(elTimeTo.value).getTime() : null;

    elViewSelectLabel.textContent = selectedViews.length > 0 ? `${selectedViews.length} selected` : 'All Views';
    elUserSelectLabel.textContent = selectedUsers.length > 0 ? `${selectedUsers.length} selected` : 'All Users';

    let filtered = allSessions;
    if (selectedViews.length > 0) filtered = filtered.filter(s => selectedViews.includes(s.view));
    if (selectedUsers.length > 0) filtered = filtered.filter(s => selectedUsers.includes(s.user));
    if (fromTime) filtered = filtered.filter(s => s.timestamp >= fromTime);
    if (toTime) filtered = filtered.filter(s => s.timestamp <= toTime);

    const minSec = parseFloat(document.getElementById('minSeconds').value);
    if (!isNaN(minSec) && minSec > 0) filtered = filtered.filter(s => s.totalTime >= minSec);

    updateDashboard(filtered);
}

// Store all sessions reference for reset
let _allCSVSessions = [];

window.resetFilters = function() {
    // Clear View, User, Min Seconds only (keep From/To time)
    document.getElementById('minSeconds').value = '';
    document.querySelectorAll('.view-checkbox').forEach(cb => cb.checked = false);
    document.querySelectorAll('.user-checkbox').forEach(cb => cb.checked = false);
    elViewSelectLabel.textContent = 'All Views';
    elUserSelectLabel.textContent = 'All Users';

    // Re-render with time filter still applied
    if (dataMode === 'csv' && _allCSVSessions.length > 0) {
        let filtered = _allCSVSessions;
        const fromTime = elTimeFrom.value ? new Date(elTimeFrom.value).getTime() : null;
        const toTime = elTimeTo.value ? new Date(elTimeTo.value).getTime() : null;
        if (fromTime) filtered = filtered.filter(s => s.timestamp >= fromTime);
        if (toTime) filtered = filtered.filter(s => s.timestamp <= toTime);
        updateDashboard(filtered);
    } else if (dataMode === 'backend') {
        fetchDashboardData([], []);
    }
};



function updateDashboard(sessions) {
    currentSessions = sessions;
    if (sessions.length === 0) {
        alert("No valid session data found.");
        loadingIndicator.classList.add('hidden');
        return;
    }

    // Sort globally by timestamp
    sessions.sort((a, b) => a.timestamp - b.timestamp);

    // Calculate KPIs
    let totalResponseTime = 0;
    const viewStats = {}; // { viewName: { totalTime, count, avgTime } }

    sessions.forEach(session => {
        totalResponseTime += session.totalTime;

        if (!viewStats[session.view]) {
            viewStats[session.view] = { totalTime: 0, count: 0 };
        }
        viewStats[session.view].totalTime += session.totalTime;
        viewStats[session.view].count += 1;
    });

    for (const view in viewStats) {
        viewStats[view].avgTime = viewStats[view].totalTime / viewStats[view].count;
    }

    const avgResponseTime = totalResponseTime / sessions.length;

    // Find Slowest/Fastest Views based on Average Time
    const sortedViews = Object.entries(viewStats).sort((a, b) => b[1].avgTime - a[1].avgTime);
    const slowestView = sortedViews[0];
    const fastestView = sortedViews[sortedViews.length - 1];

    // Update KPI UI
    elTotalSessions.textContent = sessions.length.toLocaleString();
    elAvgResponse.textContent = avgResponseTime.toFixed(2) + 's';
    
    if (slowestView) {
        elSlowestView.textContent = slowestView[0];
        elSlowestViewTime.textContent = `Avg: ${slowestView[1].avgTime.toFixed(2)}s`;
    }

    if (fastestView) {
        elFastestView.textContent = fastestView[0];
        elFastestViewTime.textContent = `Avg: ${fastestView[1].avgTime.toFixed(2)}s`;
    }

    // Store sorted slowest sessions for pagination
    allSortedSlowest = [...sessions].sort((a, b) => b.totalTime - a.totalTime);
    slowestPage = 0;
    renderSlowestPage();

    // Populate Usage Data
    const uniqueUsers = new Set();
    const userSessionsCount = {}; 

    sessions.forEach(session => {
        uniqueUsers.add(session.user);
        userSessionsCount[session.user] = (userSessionsCount[session.user] || 0) + 1;
    });

    elTotalUsersKpi.textContent = uniqueUsers.size.toLocaleString();
    elTotalUsageKpi.textContent = sessions.length.toLocaleString();

    // Most Used View
    const sortedUsageViews = Object.entries(viewStats).sort((a, b) => b[1].count - a[1].count);
    if (sortedUsageViews.length > 0) {
        elMostUsedViewKpi.textContent = sortedUsageViews[0][0];
        elMostUsedViewCountKpi.textContent = `${sortedUsageViews[0][1].count.toLocaleString()} sessions`;
    } else {
        elMostUsedViewKpi.textContent = '-';
        elMostUsedViewCountKpi.textContent = '0 sessions';
    }

    // Avg Sessions per user
    const avgSessionsPerUser = uniqueUsers.size > 0 ? sessions.length / uniqueUsers.size : 0;
    elAvgSessionsPerUserKpi.textContent = avgSessionsPerUser.toFixed(1);

    // Store sorted users for pagination
    allSortedUsers = Object.entries(userSessionsCount).sort((a, b) => b[1] - a[1]);
    usersPage = 0;
    renderUsersPage();

    // Render Charts
    renderAvgResponseChart(sortedViews);
    renderTrendChart(sessions, responseTrendMode);
    renderUsageBarChart(sortedUsageViews);
    renderUsageTrendChart(sessions, usageTrendMode);
    renderUserActivityChart(sessions, userActivityMode);

    loadingIndicator.classList.add('hidden');
    dashboardMain.classList.remove('hidden');
}

function renderAvgResponseChart(sortedViews) {
    const ctx = document.getElementById('avgResponseChart').getContext('2d');
    
    // Top 15 views to avoid clutter
    const topViews = sortedViews.slice(0, 15);

    const labels = topViews.map(v => v[0]);
    const data = topViews.map(v => v[1].avgTime);

    if (avgResponseChart) {
        avgResponseChart.destroy();
    }

    avgResponseChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Avg Response Time (s)',
                data: data,
                backgroundColor: 'rgba(59, 130, 246, 0.7)',
                borderColor: 'rgba(59, 130, 246, 1)',
                borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            onClick: (e, elements) => {
                if (elements.length > 0) {
                    const index = elements[0].index;
                    const selectedView = labels[index];
                    showViewDetails(selectedView);
                }
            },
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                },
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#94a3b8',
                        maxRotation: 45,
                        minRotation: 45
                    }
                }
            }
        }
    });
}

// Shared helper: bucket a timestamp by mode
function getTimeBucket(timestamp, mode) {
    const d = new Date(timestamp);
    if (mode === 'min') {
        const coeff = 1000 * 60;
        return new Date(Math.round(timestamp / coeff) * coeff).toISOString();
    } else if (mode === 'hour') {
        return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}:00`;
    } else { // day
        return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    }
}

function formatBucketLabel(key, mode) {
    if (mode === 'min') {
        const d = new Date(key);
        return `${d.getMonth()+1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`;
    } else if (mode === 'hour') {
        // key: "2026-05-19T14:00"
        const parts = key.split('T');
        const dateParts = parts[0].split('-');
        return `${parseInt(dateParts[1])}/${parseInt(dateParts[2])} ${parts[1]}`;
    } else { // day
        const parts = key.split('-');
        return `${parseInt(parts[1])}/${parseInt(parts[2])}`;
    }
}

window.toggleScatterPlot = function() {
    if (trendChart && trendChart.data.datasets.length > 1) {
        const isVisible = document.getElementById('toggleErrorScatter').checked;
        trendChart.data.datasets[1].hidden = !isVisible;
        trendChart.update();
    }
};

function renderTrendChart(sessions, mode) {
    const ctx = document.getElementById('trendChart').getContext('2d');
    document.getElementById('trendChart').style.cursor = 'pointer';

    const trendData = {};
    sessions.forEach(session => {
        const timeKey = getTimeBucket(session.timestamp, mode);
        if (!trendData[timeKey]) {
            trendData[timeKey] = { totalTime: 0, count: 0, sessions: [] };
        }
        trendData[timeKey].totalTime += session.totalTime;
        trendData[timeKey].count += 1;
        trendData[timeKey].sessions.push(session);
    });

    const sortedTimes = Object.keys(trendData).sort();
    const labels = sortedTimes.map(t => formatBucketLabel(t, mode));
    const data = sortedTimes.map(t => trendData[t].totalTime / trendData[t].count);

    const scatterData = [];
    const failedSessionsByTime = {};
    sessions.forEach(session => {
        if (session.maxRequestStatus === 'fail') {
            const timeKey = getTimeBucket(session.timestamp, mode);
            if (!failedSessionsByTime[timeKey]) failedSessionsByTime[timeKey] = [];
            failedSessionsByTime[timeKey].push(session);
        }
    });

    Object.keys(failedSessionsByTime).forEach(timeKey => {
        const bucketSessions = failedSessionsByTime[timeKey];
        bucketSessions.sort((a, b) => a.totalTime - b.totalTime); // Sort ascending

        let currentCluster = [];
        let currentClusterAvg = 0;

        bucketSessions.forEach(session => {
            if (currentCluster.length === 0) {
                currentCluster.push(session);
                currentClusterAvg = session.totalTime;
            } else {
                const diff = session.totalTime - currentClusterAvg;
                const threshold = Math.max(0.5, currentClusterAvg * 0.05);
                
                if (diff <= threshold) {
                    currentCluster.push(session);
                    currentClusterAvg = currentCluster.reduce((sum, s) => sum + s.totalTime, 0) / currentCluster.length;
                } else {
                    scatterData.push({
                        x: formatBucketLabel(timeKey, mode),
                        y: currentClusterAvg,
                        sessionInfo: currentCluster,
                        r: Math.min(4 + (currentCluster.length - 1) * 2, 12)
                    });
                    currentCluster = [session];
                    currentClusterAvg = session.totalTime;
                }
            }
        });
        
        if (currentCluster.length > 0) {
            scatterData.push({
                x: formatBucketLabel(timeKey, mode),
                y: currentClusterAvg,
                sessionInfo: currentCluster,
                r: Math.min(4 + (currentCluster.length - 1) * 2, 12)
            });
        }
    });

    const isScatterVisible = document.getElementById('toggleErrorScatter') ? document.getElementById('toggleErrorScatter').checked : true;

    const modeLabels = { min: 'Minute', hour: 'Hour', day: 'Day' };

    if (trendChart) {
        trendChart.destroy();
    }

    trendChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: `Avg Response Time (s) per ${modeLabels[mode]}`,
                data: data,
                borderColor: '#10b981',
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointRadius: mode === 'min' ? 1 : 3,
                order: 2
            },
            {
                type: 'scatter',
                label: 'Failed Transactions',
                data: scatterData,
                backgroundColor: 'rgba(239, 68, 68, 0.8)',
                borderColor: '#ef4444',
                pointRadius: (ctx) => ctx.raw ? ctx.raw.r : 4,
                pointHoverRadius: (ctx) => ctx.raw ? ctx.raw.r + 2 : 6,
                yAxisID: 'y1',
                hidden: !isScatterVisible,
                order: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                zoom: {
                    zoom: {
                        wheel: { enabled: true },
                        pinch: { enabled: true },
                        mode: 'x'
                    },
                    pan: {
                        enabled: true,
                        mode: 'x'
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                },
                y1: {
                    type: 'linear',
                    display: true,
                    position: 'right',
                    title: { display: true, text: 'Error Response Time (s)', color: '#f87171' },
                    grid: { drawOnChartArea: false },
                    beginAtZero: true,
                    ticks: { color: '#f87171' }
                },
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    },
                    ticks: {
                        color: '#94a3b8',
                        maxTicksLimit: 25
                    }
                }
            },
            onClick: (e, activeElements) => {
                if (activeElements.length > 0) {
                    const datasetIndex = activeElements[0].datasetIndex;
                    const dataIndex = activeElements[0].index;
                    
                    if (datasetIndex === 0) {
                        const clickedTimeKey = sortedTimes[dataIndex];
                        const sessionsAtTime = trendData[clickedTimeKey].sessions;
                        const displayLabel = labels[dataIndex];
                        showTrendDetails(displayLabel, sessionsAtTime);
                    } else if (datasetIndex === 1) {
                        const cluster = scatterData[dataIndex];
                        const displayLabel = cluster.x;
                        showTrendDetails(`Error Cluster at ${displayLabel}`, cluster.sessionInfo);
                    }
                }
            }
        }
    });
}

function showTrendDetails(timeLabel, sessions) {
    // Sort by longest duration
    const sortedSessions = sessions.sort((a, b) => b.totalTime - a.totalTime);
    
    const titlePrefix = timeLabel.startsWith('Error Cluster') ? timeLabel : `Trend Details: ${timeLabel}`;
    document.getElementById('detailsModalTitle').textContent = titlePrefix;
    const list = document.getElementById('detailsModalList');
    list.innerHTML = '';
    
    sortedSessions.forEach(s => {
        const li = document.createElement('li');
        const dateStr = new Date(s.timestamp).toLocaleString();
        li.innerHTML = `
            <div class="session-info">
                <span class="session-view">${s.view} <span style="font-size: 0.8em; color: var(--text-secondary); font-weight: normal;">(Req: ${s.maxRequestId})</span><span class="status-badge status-badge-${s.maxRequestStatus}">${s.maxRequestStatus}</span></span>
                <span class="session-time">${dateStr} • User: ${s.user} • APIs: ${s.apiCount}</span>
            </div>
            <span class="session-duration">${s.totalTime.toFixed(2)}s</span>
        `;
        list.appendChild(li);
    });
    
    document.getElementById('detailsModal').classList.remove('hidden');
}

function showViewDetails(viewName) {
    const viewSessions = currentSessions.filter(s => s.view === viewName);
    viewSessions.sort((a, b) => b.totalTime - a.totalTime); // Sort slowest first

    const modal = document.getElementById('detailsModal');
    const title = document.getElementById('detailsModalTitle');
    const list = document.getElementById('detailsModalList');

    title.textContent = `Longest APIs for View: ${viewName}`;
    list.innerHTML = '';

    viewSessions.forEach(session => {
        const li = document.createElement('li');
        const dateStr = new Date(session.timestamp).toLocaleString();
        li.innerHTML = `
            <div class="session-info">
                <span class="session-view" style="font-size: 0.9em; margin-bottom:4px;">Request ID: ${session.maxRequestId} <span class="status-badge status-badge-${session.maxRequestStatus}" style="font-size: 0.75rem;">${session.maxRequestStatus}</span></span>
                <span class="session-time" style="margin-bottom:4px;">Time: ${dateStr}   APIs in Session: ${session.apiCount}</span>
                <span class="session-time">Trace ID: ${session.maxTraceId}</span>
            </div>
            <span class="session-duration">${session.totalTime.toFixed(2)}s</span>
        `;
        list.appendChild(li);
    });

    modal.classList.remove('hidden');
}

function closeDetailsModal() {
    document.getElementById('detailsModal').classList.add('hidden');
}

function renderUsageBarChart(sortedUsageViews) {
    const ctx = document.getElementById('usageBarChart').getContext('2d');
    
    // Top 10 views for usage
    const topViews = sortedUsageViews.slice(0, 10);

    const labels = topViews.map(v => v[0]);
    const data = topViews.map(v => v[1].count);

    if (usageBarChart) {
        usageBarChart.destroy();
    }

    usageBarChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Screen Loads (Sessions)',
                data: data,
                backgroundColor: 'rgba(167, 139, 250, 0.7)', // Purple accent
                borderColor: 'rgba(139, 92, 246, 1)',
                borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                },
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#94a3b8',
                        maxRotation: 45,
                        minRotation: 45
                    }
                }
            }
        }
    });
}

function renderUsageTrendChart(sessions, mode) {
    const ctx = document.getElementById('usageTrendChart').getContext('2d');
    document.getElementById('usageTrendChart').style.cursor = 'pointer';

    const trendData = {};
    sessions.forEach(session => {
        const timeKey = getTimeBucket(session.timestamp, mode);
        if (!trendData[timeKey]) {
            trendData[timeKey] = { count: 0, sessions: [] };
        }
        trendData[timeKey].count += 1;
        trendData[timeKey].sessions.push(session);
    });

    const sortedTimes = Object.keys(trendData).sort();
    const labels = sortedTimes.map(t => formatBucketLabel(t, mode));
    const data = sortedTimes.map(t => trendData[t].count);

    const modeLabels = { min: 'Minute', hour: 'Hour', day: 'Day' };

    if (usageTrendChart) {
        usageTrendChart.destroy();
    }

    usageTrendChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: `Views per ${modeLabels[mode]}`,
                data: data,
                borderColor: '#f59e0b',
                backgroundColor: 'rgba(245, 158, 11, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointRadius: mode === 'min' ? 1 : 3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                zoom: {
                    zoom: {
                        wheel: { enabled: true },
                        pinch: { enabled: true },
                        mode: 'x'
                    },
                    pan: {
                        enabled: true,
                        mode: 'x'
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    },
                    ticks: {
                        color: '#94a3b8',
                        stepSize: 1
                    }
                },
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    },
                    ticks: {
                        color: '#94a3b8',
                        maxTicksLimit: 25
                    }
                }
            },
            onClick: (e, activeElements) => {
                if (activeElements.length > 0) {
                    const dataIndex = activeElements[0].index;
                    const clickedTimeKey = sortedTimes[dataIndex];
                    const sessionsAtTime = trendData[clickedTimeKey].sessions;
                    const displayLabel = labels[dataIndex];
                    showTrendDetails(displayLabel, sessionsAtTime);
                }
            }
        }
    });
}

// =============================================
// Trend Chart Mode Toggle (Min/Hour/Day)
// =============================================

window.switchTrendMode = function(chart, mode) {
    const toggleId = chart === 'response' ? 'responseTrendToggle' : 'usageTrendToggle';
    document.querySelectorAll(`#${toggleId} .toggle-btn`).forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === mode);
    });

    if (chart === 'response') {
        responseTrendMode = mode;
        if (currentSessions.length > 0) {
            renderTrendChart(currentSessions, mode);
        }
    } else {
        usageTrendMode = mode;
        if (currentSessions.length > 0) {
            renderUsageTrendChart(currentSessions, mode);
        }
    }
};

// =============================================
// Active Users Over Time Chart
// =============================================

window.switchUserActivityMode = function(mode) {
    userActivityMode = mode;
    // Update toggle buttons
    document.querySelectorAll('#userActivityToggle .toggle-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    // Re-render with current data
    if (currentSessions.length > 0) {
        renderUserActivityChart(currentSessions, mode);
    }
};

function renderUserActivityChart(sessions, mode) {
    const ctx = document.getElementById('userActivityChart').getContext('2d');

    // Group sessions into time buckets and count unique users per bucket
    const buckets = {}; // { bucketKey: Set of users }

    sessions.forEach(session => {
        const d = new Date(session.timestamp);
        let bucketKey;

        if (mode === 'min') {
            const coeff = 1000 * 60;
            bucketKey = new Date(Math.round(session.timestamp / coeff) * coeff).toISOString();
        } else if (mode === 'hour') {
            // Format: "YYYY-MM-DD HH:00"
            bucketKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:00`;
        } else {
            // Format: "YYYY-MM-DD"
            bucketKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        }

        if (!buckets[bucketKey]) {
            buckets[bucketKey] = new Set();
        }
        buckets[bucketKey].add(session.user);
    });

    const sortedKeys = Object.keys(buckets).sort();
    
    // Format display labels
    const labels = sortedKeys.map(key => {
        if (mode === 'min') {
            const d = new Date(key);
            return `${d.getMonth()+1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`;
        } else if (mode === 'hour') {
            // Show "5/13 14:00" format
            const parts = key.split(' ');
            const datePart = parts[0].split('-');
            return `${parseInt(datePart[1])}/${parseInt(datePart[2])} ${parts[1]}`;
        } else {
            // Show "5/13" format
            const parts = key.split('-');
            return `${parseInt(parts[1])}/${parseInt(parts[2])}`;
        }
    });

    const data = sortedKeys.map(key => buckets[key].size);

    if (userActivityChart) {
        userActivityChart.destroy();
    }

    userActivityChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Unique Users',
                data: data,
                backgroundColor: 'rgba(20, 184, 166, 0.7)',
                borderColor: 'rgba(13, 148, 136, 1)',
                borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        afterBody: function(context) {
                            const idx = context[0].dataIndex;
                            const key = sortedKeys[idx];
                            const users = [...buckets[key]].sort();
                            if (users.length <= 10) {
                                return users.map(u => '  • ' + u);
                            } else {
                                const shown = users.slice(0, 10).map(u => '  • ' + u);
                                shown.push(`  ... and ${users.length - 10} more`);
                                return shown;
                            }
                        }
                    }
                },
                zoom: {
                    zoom: {
                        wheel: { enabled: true },
                        pinch: { enabled: true },
                        mode: 'x'
                    },
                    pan: {
                        enabled: true,
                        mode: 'x'
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    },
                    ticks: {
                        color: '#94a3b8',
                        stepSize: 1
                    },
                    title: {
                        display: true,
                        text: 'Unique Users',
                        color: '#94a3b8'
                    }
                },
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#94a3b8',
                        maxRotation: 45,
                        minRotation: 45,
                        maxTicksLimit: 30
                    },
                    title: {
                        display: true,
                        text: mode === 'hour' ? 'Time (Hourly)' : 'Date (Daily)',
                        color: '#94a3b8'
                    }
                }
            },
            onClick: (e, activeElements) => {
                if (activeElements.length > 0) {
                    const dataIndex = activeElements[0].index;
                    const key = sortedKeys[dataIndex];
                    const users = [...buckets[key]].sort();
                    const displayLabel = labels[dataIndex];
                    showUserActivityDetails(displayLabel, users);
                }
            }
        }
    });
}

function showUserActivityDetails(timeLabel, users) {
    document.getElementById('detailsModalTitle').textContent = `Active Users: ${timeLabel} (${users.length} users)`;
    const list = document.getElementById('detailsModalList');
    list.innerHTML = '';

    users.forEach(user => {
        const li = document.createElement('li');
        li.style.userSelect = 'text';
        li.style.cursor = 'text';
        li.innerHTML = `
            <div class="session-info">
                <span class="session-view" style="user-select:text; cursor:text;">${user}</span>
            </div>
        `;
        list.appendChild(li);
    });

    document.getElementById('detailsModal').classList.remove('hidden');
}

// =============================================
// Pagination for Slowest Sessions & Active Users
// =============================================

function renderSlowestPage() {
    const start = slowestPage * SLOWEST_PAGE_SIZE;
    const end = Math.min(start + SLOWEST_PAGE_SIZE, allSortedSlowest.length);
    const pageItems = allSortedSlowest.slice(start, end);
    const totalPages = Math.ceil(allSortedSlowest.length / SLOWEST_PAGE_SIZE);

    elSlowestSessionsList.innerHTML = '';
    pageItems.forEach((session, idx) => {
        const rank = start + idx + 1;
        const li = document.createElement('li');
        const dateStr = new Date(session.timestamp).toLocaleString();
        li.innerHTML = `
            <div class="session-info">
                <span class="session-view"><span class="rank-badge">#${rank}</span> ${session.view} <span style="font-size: 0.8em; color: var(--text-secondary); font-weight: normal;">(Req: ${session.maxRequestId})</span><span class="status-badge status-badge-${session.maxRequestStatus}">${session.maxRequestStatus}</span></span>
                <span class="session-time">${dateStr} \u2022 User: ${session.user} \u2022 APIs: ${session.apiCount}</span>
            </div>
            <span class="session-duration">${session.totalTime.toFixed(2)}s</span>
        `;
        elSlowestSessionsList.appendChild(li);
    });

    // Update page indicator
    document.getElementById('slowestPageInfo').textContent = allSortedSlowest.length > 0 ? `${start + 1}-${end}` : '0';
    document.getElementById('slowestFirst').disabled = slowestPage === 0;
    document.getElementById('slowestPrev').disabled = slowestPage === 0;
    document.getElementById('slowestNext').disabled = slowestPage >= totalPages - 1;
    document.getElementById('slowestLast').disabled = slowestPage >= totalPages - 1;
}

function renderUsersPage() {
    const start = usersPage * USERS_PAGE_SIZE;
    const end = Math.min(start + USERS_PAGE_SIZE, allSortedUsers.length);
    const pageItems = allSortedUsers.slice(start, end);
    const totalPages = Math.ceil(allSortedUsers.length / USERS_PAGE_SIZE);

    elTopUsersList.innerHTML = '';
    elTopUsersList.classList.add('compact-list');
    pageItems.forEach(([user, count], idx) => {
        const rank = start + idx + 1;
        const li = document.createElement('li');
        li.innerHTML = `
            <div class="session-info">
                <span class="session-view"><span class="rank-badge">#${rank}</span> ${user}</span>
            </div>
            <span class="session-duration" style="background:rgba(59,130,246,0.1); color:var(--accent-color);">${count} views</span>
        `;
        elTopUsersList.appendChild(li);
    });

    // Update page indicator
    document.getElementById('usersPageInfo').textContent = allSortedUsers.length > 0 ? `${start + 1}-${end}` : '0';
    document.getElementById('usersFirst').disabled = usersPage === 0;
    document.getElementById('usersPrev').disabled = usersPage === 0;
    document.getElementById('usersNext').disabled = usersPage >= totalPages - 1;
    document.getElementById('usersLast').disabled = usersPage >= totalPages - 1;
}

window.paginateSlowest = function(direction) {
    const totalPages = Math.ceil(allSortedSlowest.length / SLOWEST_PAGE_SIZE);
    if (direction === 'first') slowestPage = 0;
    else if (direction === 'last') slowestPage = totalPages - 1;
    else slowestPage = Math.max(0, Math.min(slowestPage + direction, totalPages - 1));
    renderSlowestPage();
};

window.paginateUsers = function(direction) {
    const totalPages = Math.ceil(allSortedUsers.length / USERS_PAGE_SIZE);
    if (direction === 'first') usersPage = 0;
    else if (direction === 'last') usersPage = totalPages - 1;
    else usersPage = Math.max(0, Math.min(usersPage + direction, totalPages - 1));
    renderUsersPage();
};
