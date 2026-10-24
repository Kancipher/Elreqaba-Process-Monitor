function sanitizeRow(html) {
    const template = document.createElement('template');
    template.innerHTML = DOMPurify.sanitize(`<table><tbody><tr>${html}</tr></tbody></table>`);
    return template.content.querySelector('tr')?.innerHTML || '';
}
function sanitizeTable(html) {
    const template = document.createElement('template');
    template.innerHTML = DOMPurify.sanitize(`<table>${html}</table>`);
    return template.content.querySelector('table')?.innerHTML || '';
}
function escapeHTML(value) { return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }

        const processIdentities = new Map();
        const bridge = window.processMonitor;
        const ipcRenderer = { ...bridge, send(channel, payload) {
            bridge.send(channel, channel === 'process-action' ? { ...payload, expectedStart: processIdentities.get(payload.pid) } : payload);
        } };
        let selectedProcess = null;
        let isUpdatePaused = false;
        let memoryChart = null;
        let cpuChart = null;
        let trackMemoryChart = null;
        let trackCpuChart = null;
        let trackedData = {
            history: new Map(),
            colors: new Map(),
            hidden: new Map(),
            maxHistory: 20
        };
        let memoryHistory = [];
        let processColors = new Map();
        let hiddenDatasets = new Map();
        let isGrouped = false;
        let isFocusMode = false;
        let groupedProcesses = new Map();
        let starterAppTimers = new Map();
        const STARTER_APP_TIMEOUT = 5000; // 5 seconds for testing (originally 30 seconds)

        const DISTINCT_COLORS = [
            '#FF6B6B', // Red
            '#4ECDC4', // Teal
            '#45B7D1', // Light Blue
            '#96CEB4', // Sage
            '#FFEEAD', // Light Yellow
            '#D4A5A5', // Dusty Rose
            '#9B59B6', // Purple
            '#3498DB', // Blue
            '#E67E22', // Orange
            '#2ECC71', // Green
            '#F1C40F', // Yellow
            '#E74C3C', // Bright Red
            '#1ABC9C', // Turquoise
            '#9B59B6', // Violet
            '#34495E'  // Navy
        ];

        let colorIndex = 0;
        function getRandomColor() {
            const color = DISTINCT_COLORS[colorIndex];
            colorIndex = (colorIndex + 1) % DISTINCT_COLORS.length;
            return color;
        }

        function formatBytes(bytes) {
            if (bytes === 0) return '0 B';
            const k = 1024;
            const sizes = ['B', 'KB', 'MB', 'GB'];
            const i = Math.floor(Math.log(bytes) / Math.log(k));
            return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
        }

        function updateProcessList(processes) {
            if (!processes || !Array.isArray(processes)) {
                console.error('Invalid processes data received:', processes);
                return;
            }

            for (const item of processes) processIdentities.set(item.pid, item.start);
            checkStarterApps(processes);

            const mainTable = document.querySelector('table.process-table');
            if (mainTable) {
                mainTable.classList.toggle('grouped-mode', isGrouped);
            }
            
            if (isGrouped) {
                const groups = groupProcesses(processes);
                renderGroupedProcesses(groups);
            } else {
                const tbody = document.getElementById('processList');
                tbody.innerHTML = DOMPurify.sanitize('');
                
                if (processes.length === 0) {
                    const row = document.createElement('tr');
                    row.innerHTML = sanitizeRow('<td colspan="6" style="text-align: center;">No processes found</td>');
                    tbody.appendChild(row);
                    return;
                }

                processes.forEach(process => {
                    const row = createProcessRow(process);
                    if (isFocusMode) {
                        row.classList.toggle('focused', process.cpu > 5); // Focus on processes using more than 5% CPU
                    }
                    tbody.appendChild(row);
                });
            }
        }

        function getColorForProcess(processName) {
            if (!processColors.has(processName)) {
                processColors.set(processName, getRandomColor());
            }
            return processColors.get(processName);
        }

        function normalizeProcessName(name) {
            // remove numbers and special characters, lowercase
            return name.replace(/[0-9]+/g, '').replace(/[^a-zA-Z]/g, '').toLowerCase();
        }

        function groupProcessData(processData) {
            const grouped = new Map();
            processData.forEach(process => {
                const normalizedName = normalizeProcessName(process.name);
                if (grouped.has(normalizedName)) {
                    const existing = grouped.get(normalizedName);
                    existing.cpu += process.cpu;
                    existing.memory += process.memory;
                    existing.instances.push(process.name);
                } else {
                    grouped.set(normalizedName, {
                        name: process.name,
                        normalizedName: normalizedName,
                        cpu: process.cpu,
                        memory: process.memory,
                        instances: [process.name]
                    });
                }
            });
            return Array.from(grouped.values())
                .sort((a, b) => b.cpu - a.cpu)
                .slice(0, 30); // Limit to top 8 processes for better readability
        }

        function initializeCharts() {
            const chartContainer = document.querySelector('.chart-row');
            chartContainer.style.display = 'flex';
            chartContainer.style.flexDirection = 'column';
            chartContainer.style.gap = '10px';
            chartContainer.style.padding = '20px';
            chartContainer.style.backgroundColor = 'white';
            chartContainer.style.borderRadius = '8px';

            const chartsRow = document.createElement('div');
            chartsRow.style.display = 'flex';
            chartsRow.style.flexDirection = 'row';
            chartsRow.style.gap = '20px';
            chartsRow.style.justifyContent = 'center';
            chartsRow.style.height = '200px';

            const memorySection = document.createElement('div');
            memorySection.style.flex = '1';
            memorySection.style.maxWidth = '45%';
            memorySection.style.height = '100%';
            memorySection.innerHTML = DOMPurify.sanitize('<h3 style="text-align: center; margin-bottom: 5px; font-size: 14px;">Memory Usage Over Time</h3>');
            
            const cpuSection = document.createElement('div');
            cpuSection.style.flex = '1';
            cpuSection.style.maxWidth = '45%';
            cpuSection.style.height = '100%';
            cpuSection.innerHTML = DOMPurify.sanitize('<h3 style="text-align: center; margin-bottom: 5px; font-size: 14px;">CPU Usage Distribution</h3>');

            const memoryCanvas = document.getElementById('memoryChart');
            const cpuCanvas = document.getElementById('cpuChart');
            memorySection.appendChild(memoryCanvas);
            cpuSection.appendChild(cpuCanvas);

            chartsRow.appendChild(memorySection);
            chartsRow.appendChild(cpuSection);

            const legendContainer = document.createElement('div');
            legendContainer.style.display = 'flex';
            legendContainer.style.justifyContent = 'center';
            legendContainer.style.flexWrap = 'wrap';
            legendContainer.style.gap = '15px';
            legendContainer.style.padding = '10px';
            legendContainer.style.marginTop = '10px';

            chartContainer.innerHTML = DOMPurify.sanitize('');
            chartContainer.appendChild(chartsRow);
            chartContainer.appendChild(legendContainer);

            const memoryCtx = memoryCanvas.getContext('2d');
            memoryChart = new Chart(memoryCtx, {
                type: 'line',
                data: {
                    labels: [],
                    datasets: []
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: {
                        duration: 300
                    },
                    layout: {
                        padding: {
                            left: 10,
                            right: 10,
                            top: 10,
                            bottom: 10
                        }
                    },
                    scales: {
                        x: {
                            grid: {
                                display: false
                            },
                            ticks: {
                                maxTicksLimit: 8,
                                maxRotation: 0,
                                font: {
                                    size: 10
                                }
                            }
                        },
                        y: {
                            beginAtZero: true,
                            title: {
                                display: false
                            },
                            ticks: {
                                callback: function(value) {
                                    return formatBytes(value);
                                },
                                maxTicksLimit: 5,
                                font: {
                                    size: 10
                                }
                            },
                            grid: {
                                color: 'rgba(0,0,0,0.1)'
                            }
                        }
                    },
                    plugins: {
                        legend: {
                            display: false
                        }
                    }
                }
            });

            // CPU Chart
            const cpuCtx = cpuCanvas.getContext('2d');
            cpuChart = new Chart(cpuCtx, {
                type: 'pie',
                data: {
                    labels: [],
                    datasets: [{
                        data: [],
                        backgroundColor: []
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    layout: {
                        padding: {
                            left: 10,
                            right: 10,
                            top: 10,
                            bottom: 10
                        }
                    },
                    plugins: {
                        legend: {
                            display: false
                        }
                    }
                }
            });

            // Style chart containers
            document.querySelectorAll('.chart-container').forEach(container => {
                container.style.height = '160px';
                container.style.position = 'relative';
            });
        }

        function updateCharts(metrics) {
            const groupingMethod = document.getElementById('groupingMethod')?.value || 'name';
            let groupedData;
            if (!isGrouped) {
                groupedData = metrics.processData.map(proc => ({
                    name: proc.name,
                    pid: proc.pid,
                    totalCpu: proc.cpu,
                    totalMemory: proc.memory,
                    processes: [proc]
                }));
            } else if (lastGroupedProcesses) {
                groupedData = Array.from(lastGroupedProcesses.values());
            } else {
                return; // No data to show
            }
            
            const timestamp = metrics.timestamp;
            memoryHistory.push(timestamp);
            if (memoryHistory.length > trackedData.maxHistory) {
                memoryHistory.shift();
            }

            if (memoryChart.data.datasets.length === 0) {
                memoryChart.data.datasets = groupedData.map(group => {
                    const color = getColorForProcess(group.name + (group.pid ? group.pid : ''));
                    return {
                        label: group.name,
                        data: new Array(memoryHistory.length).fill(group.totalMemory),
                        borderColor: color,
                        backgroundColor: color + '40',
                        tension: 0.1,
                        fill: false
                    };
                });
            } else {
                groupedData.forEach((group, index) => {
                    if (index < memoryChart.data.datasets.length) {
                        const dataset = memoryChart.data.datasets[index];
                        dataset.data.push(group.totalMemory);
                        if (dataset.data.length > trackedData.maxHistory) {
                            dataset.data.shift();
                        }
                        dataset.label = group.name;
                        const color = getColorForProcess(group.name + (group.pid ? group.pid : ''));
                        dataset.borderColor = color;
                        dataset.backgroundColor = color + '40';
                    }
                });


                while (memoryChart.data.datasets.length > groupedData.length) {
                    memoryChart.data.datasets.pop();
                }
            }

            memoryChart.data.labels = memoryHistory;
            memoryChart.update('none');

            cpuChart.data.labels = groupedData.map(g => g.name);
            cpuChart.data.datasets[0].data = groupedData.map(g => g.totalCpu);
            cpuChart.data.datasets[0].backgroundColor = groupedData.map(g => getColorForProcess(g.name + (g.pid ? g.pid : '')));
            cpuChart.update('none');

            const legendContainer = document.querySelector('.chart-row > div:last-child');
            legendContainer.innerHTML = DOMPurify.sanitize('');
            groupedData.forEach((group, index) => {
                const color = getColorForProcess(group.name + (group.pid ? group.pid : ''));
                const legendItem = document.createElement('div');
                legendItem.style.display = 'flex';
                legendItem.style.alignItems = 'center';
                legendItem.style.gap = '5px';
                legendItem.style.cursor = 'pointer';
                legendItem.style.fontSize = '12px';
                legendItem.style.padding = '2px 5px';
                legendItem.style.borderRadius = '4px';
                legendItem.style.transition = 'all 0.2s ease';
                
                const processCount = group.processes ? ` (${group.processes.length} processes)` : '';
                const ppidLabel = group.pid && groupingMethod === 'ppid' ? ` (Parent PID: ${group.pid})` : '';
                legendItem.innerHTML = DOMPurify.sanitize(`
                    <span style=\"width: 12px; height: 12px; background-color: ${color}; display: inline-block; border-radius: 2px;\"></span>
                    <span>${escapeHTML(group.name)}${ppidLabel}${processCount}</span>
                `);
                
                legendItem.addEventListener('mouseenter', () => {
                    legendItem.style.backgroundColor = 'var(--bg-tertiary)';
                });
                legendItem.addEventListener('mouseleave', () => {
                    legendItem.style.backgroundColor = '';
                });
                
                legendItem.onclick = () => {
                    const isHidden = memoryChart.getDatasetMeta(index).hidden;
                    memoryChart.getDatasetMeta(index).hidden = !isHidden;
                    cpuChart.getDatasetMeta(0).data[index].hidden = !isHidden;
                    legendItem.style.opacity = isHidden ? '1' : '0.5';
                    memoryChart.update();
                    cpuChart.update();
                };
                legendContainer.appendChild(legendItem);
            });
        }

        function initializeTrackCharts() {
            const memoryCtx = document.getElementById('trackMemoryChart').getContext('2d');
            const cpuCtx = document.getElementById('trackCpuChart').getContext('2d');

            const commonConfig = {
                type: 'line',
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    plugins: {
                        legend: {
                            position: 'top',
                            labels: {
                                color: '#3b82f6', // Using blue that's visible in both modes
                                padding: 10,
                                font: { size: 11 }
                            }
                        },
                        title: {
                            display: true,
                            color: '#3b82f6', // Using blue that's visible in both modes
                            font: { size: 14 }
                        }
                    },
                    scales: {
                        x: {
                            grid: {
                                color: 'var(--border-color)'
                            },
                            ticks: {
                                color: '#3b82f6', // Using blue that's visible in both modes
                                maxRotation: 0,
                                maxTicksLimit: 10
                            }
                        },
                        y: {
                            grid: {
                                color: 'var(--border-color)'
                            },
                            ticks: {
                                color: '#3b82f6', // Using blue that's visible in both modes
                                padding: 5
                            }
                        }
                    }
                }
            };

            // Memory Chart
            trackMemoryChart = new Chart(memoryCtx, {
                ...commonConfig,
                data: {
                    labels: [],
                    datasets: []
                },
                options: {
                    ...commonConfig.options,
                    plugins: {
                        ...commonConfig.options.plugins,
                        title: {
                            ...commonConfig.options.plugins.title,
                            text: 'Memory Usage History'
                        }
                    },
                    scales: {
                        ...commonConfig.options.scales,
                        y: {
                            ...commonConfig.options.scales.y,
                            beginAtZero: true,
                            suggestedMin: 0,
                            suggestedMax: 10 * 1024 * 1024, // Start with 10MB max, will auto-adjust
                            ticks: {
                                ...commonConfig.options.scales.y.ticks,
                                callback: formatBytes,
                                stepSize: 1024 * 1024 // 1MB steps
                            }
                        }
                    }
                }
            });

            // CPU Chart
            trackCpuChart = new Chart(cpuCtx, {
                ...commonConfig,
                data: {
                    labels: [],
                    datasets: []
                },
                options: {
                    ...commonConfig.options,
                    plugins: {
                        ...commonConfig.options.plugins,
                        title: {
                            ...commonConfig.options.plugins.title,
                            text: 'CPU Usage History'
                        }
                    },
                    scales: {
                        ...commonConfig.options.scales,
                        y: {
                            ...commonConfig.options.scales.y,
                            beginAtZero: true,
                            suggestedMin: 0,
                            suggestedMax: 100,
                            ticks: {
                                ...commonConfig.options.scales.y.ticks,
                                callback: value => value.toFixed(1) + '%',
                                stepSize: 20 // Show ticks every 20%
                            }
                        }
                    }
                }
            });
        }

        function updateTrackCharts(processes) {
            const isGrouped = document.getElementById('groupButton').classList.contains('button-primary');
            const groupingMethod = document.getElementById('groupingMethod')?.value || 'name';
            
            // Clear existing history when switching modes
            if (isGrouped !== trackedData.isGrouped) {
                trackedData.history.clear();
                trackedData.colors.clear();
                trackedData.hidden.clear();
                colorIndex = 0;
                trackedData.isGrouped = isGrouped;
            }
            
            if (isGrouped) {
                // Group the processes based on the current grouping method
                const groups = new Map();
                
                if (groupingMethod === 'name') {
                    processes.forEach(process => {
                        const name = process.name;
                        if (!groups.has(name)) {
                            groups.set(name, {
                                name: name,
                                processes: [],
                                totalCpu: 0,
                                totalMemory: 0
                            });
                        }
                        const group = groups.get(name);
                        group.processes.push(process);
                        group.totalCpu += process.cpu;
                        group.totalMemory += process.memory;
                    });
                } else if (groupingMethod === 'ppid') {
                    const processMap = new Map();
                    processes.forEach(process => {
                        processMap.set(process.pid, process);
                    });
                    
                    processes.forEach(process => {
                        const parentPid = process.ppid || process.pid;
                        const groupId = `pid-${parentPid}`;
                        
                        if (!groups.has(groupId)) {
                            const parentProcess = processMap.get(parentPid);
                            groups.set(groupId, {
                                name: parentProcess ? parentProcess.name : `PID ${parentPid}`,
                                pid: parentPid,
                                processes: [],
                                totalCpu: 0,
                                totalMemory: 0
                            });
                        }
                        const group = groups.get(groupId);
                        group.processes.push(process);
                        group.totalCpu += process.cpu;
                        group.totalMemory += process.memory;
                    });
                }
                
                // Update charts with grouped data
                const timestamp = new Date().toLocaleTimeString();
                
                groups.forEach((group, name) => {
                    const id = name;
                    if (!trackedData.colors.has(id)) {
                        trackedData.colors.set(id, getRandomColor());
                    }
                    
                    if (!trackedData.history.has(id)) {
                        trackedData.history.set(id, {
                            timestamps: [],
                            memory: [],
                            cpu: []
                        });
                    }
                    
                    const history = trackedData.history.get(id);
                    history.timestamps.push(timestamp);
                    history.memory.push(group.totalMemory);
                    history.cpu.push(group.totalCpu / group.processes.length);
                    
                    if (history.timestamps.length > 30) {
                        history.timestamps.shift();
                        history.memory.shift();
                        history.cpu.shift();
                    }
                });
            } else {
                // Update charts with individual process data
                const timestamp = new Date().toLocaleTimeString();
                
                processes.forEach(process => {
                    const id = process.pid;
                    if (!trackedData.colors.has(id)) {
                        trackedData.colors.set(id, getRandomColor());
                    }
                    
                    if (!trackedData.history.has(id)) {
                        trackedData.history.set(id, {
                            timestamps: [],
                            memory: [],
                            cpu: []
                        });
                    }
                    
                    const history = trackedData.history.get(id);
                    history.timestamps.push(timestamp);
                    history.memory.push(process.memory);
                    history.cpu.push(process.cpu);
                    
                    if (history.timestamps.length > 30) {
                        history.timestamps.shift();
                        history.memory.shift();
                        history.cpu.shift();
                    }
                });
            }
            
            // Update Memory Chart
            if (trackMemoryChart) {
                const datasets = Array.from(trackedData.history.entries()).map(([id, data]) => ({
                    label: isGrouped ? `Group: ${id}` : `PID ${id}`,
                    data: data.memory,
                    borderColor: trackedData.colors.get(id),
                    backgroundColor: trackedData.colors.get(id) + '20',
                    fill: true,
                    tension: 0.4
                }));
                
                trackMemoryChart.data.labels = Array.from(trackedData.history.values())[0]?.timestamps || [];
                trackMemoryChart.data.datasets = datasets;
                trackMemoryChart.update('none');
            }
            
            // Update CPU Chart
            if (trackCpuChart) {
                const datasets = Array.from(trackedData.history.entries()).map(([id, data]) => ({
                    label: isGrouped ? `Group: ${id}` : `PID ${id}`,
                    data: data.cpu,
                    borderColor: trackedData.colors.get(id),
                    backgroundColor: trackedData.colors.get(id) + '20',
                    fill: true,
                    tension: 0.4
                }));
                
                trackCpuChart.data.labels = Array.from(trackedData.history.values())[0]?.timestamps || [];
                trackCpuChart.data.datasets = datasets;
                trackCpuChart.update('none');
            }
        }

        function updateTrackedProcesses(processes) {
            for (const item of processes) processIdentities.set(item.pid, item.start);
            const trackedList = document.getElementById('trackedList');
            const groupedList = document.getElementById('groupedList');
            trackedList.innerHTML = DOMPurify.sanitize('');
            groupedList.innerHTML = DOMPurify.sanitize('');
            
            const isGrouped = document.getElementById('groupButton').classList.contains('button-primary');
            const groupingMethod = document.getElementById('groupingMethod')?.value || 'name';
            
            if (isGrouped) {
                const groups = new Map();
                
                if (groupingMethod === 'name') {
                    processes.forEach(process => {
                        const name = process.name;
                        if (!groups.has(name)) {
                            groups.set(name, {
                                name: name,
                                processes: [],
                                totalCpu: 0,
                                totalMemory: 0
                            });
                        }
                        const group = groups.get(name);
                        group.processes.push(process);
                        group.totalCpu += process.cpu;
                        group.totalMemory += process.memory;
                    });
                } else if (groupingMethod === 'ppid') {
                    const processMap = new Map();
                    processes.forEach(process => {
                        processMap.set(process.pid, process);
                    });
                    
                    processes.forEach(process => {
                        const parentPid = process.ppid || process.pid;
                        const groupId = `pid-${parentPid}`;
                        
                        if (!groups.has(groupId)) {
                            const parentProcess = processMap.get(parentPid);
                            groups.set(groupId, {
                                name: parentProcess ? parentProcess.name : `PID ${parentPid}`,
                                pid: parentPid,
                                processes: [],
                                totalCpu: 0,
                                totalMemory: 0
                            });
                        }
                        const group = groups.get(groupId);
                        group.processes.push(process);
                        group.totalCpu += process.cpu;
                        group.totalMemory += process.memory;
                    });
                }
                
                groups.forEach((group, name) => {
                    const groupCard = document.createElement('div');
                    groupCard.className = 'group-card';
                    
                    const pids = group.processes.map(p => p.pid).join(', ');
                    const processCount = group.processes.length;
                    
                    groupCard.innerHTML = DOMPurify.sanitize(`
                        <div class="group-card-title">${escapeHTML(name)}</div>
                        <div class="group-card-content">
                            <div>Process Count: ${processCount}</div>
                            <div>PIDs: ${pids}</div>
                            <div>Total Memory: ${formatBytes(group.totalMemory)}</div>
                            <div>Average CPU: ${(group.totalCpu / processCount).toFixed(1)}%</div>
                        </div>
                        <button class="remove-button" data-command="untrack-group" data-group="${escapeHTML(name)}">Remove Group</button>
                    `);
                    
                    groupedList.appendChild(groupCard);
                });
                
                trackedList.style.display = 'none';
                groupedList.style.display = 'block';
            } else {
                // Show individual processes
                processes.forEach(process => {
                    const processCard = document.createElement('div');
                    processCard.className = 'process-card';
                    
                    processCard.innerHTML = DOMPurify.sanitize(`
                        <span>PID: ${process.pid}</span>
                        <span>${escapeHTML(process.name)}</span>
                        <button class="remove-button" data-command="untrack" data-pid="${process.pid}">Remove</button>
                    `);
                    
                    trackedList.appendChild(processCard);
                });
                
                trackedList.style.display = 'block';
                groupedList.style.display = 'none';
            }
        }

        function untrackGroup(groupName) {
            const isGrouped = document.getElementById('groupButton').classList.contains('button-primary');
            const groupingMethod = document.getElementById('groupingMethod')?.value || 'name';
            
            if (isGrouped) {
                const groupCard = Array.from(document.querySelectorAll('.group-card')).find(card => card.querySelector('.group-card-title')?.textContent === groupName);
                if (groupCard) {
                    const pids = groupCard.querySelector('.group-card-content').textContent
                        .match(/PIDs: ([\d, ]+)/)[1]
                        .split(',')
                        .map(pid => parseInt(pid.trim()));
                    
                    pids.forEach(pid => {
                        untrackProcess(pid);
                    });
                }
            }
        }

        function untrackProcess(pid) {
            ipcRenderer.send('untrack-process', pid);
            trackedData.history.delete(pid);
            if (trackedData.history.size === 0) {
                colorIndex = 0; // Reset when all processes are untracked
            }
        }

        document.querySelectorAll('.tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
                document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));                
                tab.classList.add('active');
                document.getElementById(tab.dataset.tab).classList.add('active');
            });
        });

        document.getElementById('pauseUpdate').addEventListener('click', function() {
            isUpdatePaused = !isUpdatePaused;
            this.innerHTML = DOMPurify.sanitize(`
                <span class="icon">${isUpdatePaused ? '▶️' : '⏸️'}</span>
                <span>${isUpdatePaused ? 'Resume Update' : 'Pause Update'}</span>
            `);
            
            if (!isUpdatePaused) {
                const activeTab = document.querySelector('.tab-content.active');
                if (activeTab && activeTab.id === 'track') {
                    updateTrackCharts(lastTrackedProcesses);
                }
            }
        });

        document.getElementById('refresh').addEventListener('click', () => {
            const wasUpdatePaused = isUpdatePaused;
            isUpdatePaused = true; // Temporarily pause updates
            ipcRenderer.send('refresh-processes');
            setTimeout(() => {
                isUpdatePaused = wasUpdatePaused; // Restore previous pause state
            }, 100);
        });

        document.querySelector('.tab[data-tab="graphs"]').addEventListener('click', () => {
            if (!memoryChart || !cpuChart) {
                initializeCharts();
            }
        });

        document.getElementById('addTrack').addEventListener('click', () => {
            const pid = document.getElementById('trackPid').value;
            if (pid) {
                ipcRenderer.send('track-process', pid);
                document.getElementById('trackPid').value = '';
            }
        });

        document.querySelector('.tab[data-tab="track"]').addEventListener('click', () => {
            if (!trackMemoryChart || !trackCpuChart) {
                initializeTrackCharts();
            }
        });

        ipcRenderer.on('process-update', (event, data) => {
            if (!isUpdatePaused) {
                updateProcessList(data.processes);
                if (document.querySelector('.tab-content#graphs').classList.contains('active')) {
                    updateCharts(data.metrics);
                }
                if (document.querySelector('.tab-content#track').classList.contains('active')) {
                    updateTrackedProcesses(data.trackedProcesses || []);
                    updateTrackCharts(data.trackedProcesses || []);
                }
            }
        });

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.action-menu') && !e.target.closest('.process-row')) {
                const menu = document.getElementById('actionMenu');
                if (menu) menu.style.display = 'none';
            }
        });

        const groupProcessesCheckbox = document.getElementById('groupProcesses');
        if (groupProcessesCheckbox) {
            groupProcessesCheckbox.addEventListener('change', function() {
                trackedData.history.clear();
                trackedData.colors.clear();
                trackedData.hidden.clear();
                colorIndex = 0;
            });
        }

        const themeToggle = document.getElementById('themeToggle');
        let isDarkMode = false;

        function toggleTheme() {
            isDarkMode = !isDarkMode;
            document.documentElement.setAttribute('data-theme', isDarkMode ? 'dark' : 'light');
            themeToggle.textContent = isDarkMode ? '☀️' : '🌙';
            
            // Update chart themes if they exist
            if (window.memoryChart) {
                updateChartTheme(window.memoryChart);
            }
            if (window.cpuChart) {
                updateChartTheme(window.cpuChart);
            }
        }

        function updateChartTheme(chart) {
            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            const textColor = isDark ? '#f8fafc' : '#0f172a';
            const gridColor = isDark ? '#334155' : '#e2e8f0';
            const backgroundColor = isDark ? '#1e293b' : '#ffffff';
            
            if (chart.options.scales) {
                Object.values(chart.options.scales).forEach(scale => {
                    if (scale.grid) scale.grid.color = gridColor;
                    if (scale.ticks) scale.ticks.color = textColor;
                });
            }

            if (chart.options.plugins && chart.options.plugins.legend) {
                chart.options.plugins.legend.labels.color = textColor;
            }

            chart.canvas.parentElement.style.backgroundColor = backgroundColor;
            chart.update();
        }

        themeToggle.addEventListener('click', toggleTheme);

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                }
            });
        }, {
            threshold: 0.1
        });

        document.querySelectorAll('.chart-container').forEach(el => {
            observer.observe(el);
        });

        function showActionMenu(e, process) {
            const menu = document.getElementById('actionMenu');
            const rect = e.target.closest('tr').getBoundingClientRect();
            
            // Position the menu
            menu.style.left = `${rect.right + 5}px`;
            menu.style.top = `${rect.top}px`;
            
            // Simple display toggle
            menu.classList.add('visible');
            selectedProcess = process;

            // Prevent event bubbling
            e.stopPropagation();
        }

        function createProcessRow(process) {
            const row = document.createElement('tr');
            row.className = 'process-row';
            row.dataset.pid = process.pid;
            
            row.innerHTML = sanitizeRow(`
                <td>${process.pid}</td>
                <td>${escapeHTML(process.name)}</td>
                <td>${process.cpu.toFixed(1)}%</td>
                <td>${formatBytes(process.memory)}</td>
                <td>${escapeHTML(process.state)}</td>
                <td>${process.niceness !== undefined ? process.niceness : ''}</td>
                <td class="actions-cell">
                    <button class="action-button" data-command="actions" data-pid="${process.pid}">⋮</button>
                </td>
            `);

            return row;
        }

        function showActions(event, pid) {
            event.stopPropagation();
            
            document.querySelectorAll('.dropdown-menu').forEach(menu => {
                document.body.removeChild(menu);
            });
            
            const dropdown = document.createElement('div');
            dropdown.className = 'dropdown-menu';
            dropdown.innerHTML = DOMPurify.sanitize(`
                <div class="dropdown-item" data-action="kill">
                    ⚡ Kill Process
                </div>
                <div class="dropdown-item" data-action="pause">
                    ⏸️ Pause Process
                </div>
                <div class="dropdown-item" data-action="resume">
                    ▶️ Resume Process
                </div>
                <div class="dropdown-item" data-action="niceness">
                    ⚙️ Change Priority
                </div>
            `);

            const button = event.currentTarget;
            const rect = button.getBoundingClientRect();
            
            document.body.appendChild(dropdown);
            
            dropdown.style.display = 'block';
            dropdown.style.left = `${rect.right + 5}px`;
            dropdown.style.top = `${rect.top}px`;

            const dropdownRect = dropdown.getBoundingClientRect();
            if (dropdownRect.right > window.innerWidth) {
                dropdown.style.left = `${rect.left - dropdownRect.width - 5}px`;
            }
            if (dropdownRect.bottom > window.innerHeight) {
                dropdown.style.top = `${rect.bottom - dropdownRect.height}px`;
            }

            // Add event listeners
            dropdown.querySelector('[data-action="kill"]').addEventListener('click', function(e) {
                handleAction('kill', pid);
            });
            dropdown.querySelector('[data-action="pause"]').addEventListener('click', function(e) {
                handleAction('pause', pid);
            });
            dropdown.querySelector('[data-action="resume"]').addEventListener('click', function(e) {
                handleAction('resume', pid);
            });
            dropdown.querySelector('[data-action="niceness"]').addEventListener('click', function(e) {
                showNicenessPrompt(pid);
            });
        }

        function handleAction(action, pid) {
            
            // Find any dropdown menu and remove it
            document.querySelectorAll('.dropdown-menu').forEach(menu => {
                if (document.body.contains(menu)) {
                    document.body.removeChild(menu);
                }
            });

            // Send the action to main process
            ipcRenderer.send('process-action', {
                action,
                pid: pid
            });
            
            ipcRenderer.once(`process-action-result-${pid}`, (event, { success, error, action, pid }) => {
                if (success) {
                    // Show a brief success message
                    const notification = document.createElement('div');
                    notification.style.position = 'fixed';
                    notification.style.bottom = '20px';
                    notification.style.right = '20px';
                    notification.style.backgroundColor = '#dcfce7';
                    notification.style.color = '#166534';
                    notification.style.padding = '12px 20px';
                    notification.style.borderRadius = '8px';
                    notification.style.boxShadow = '0 2px 4px rgba(0,0,0,0.1)';
                    notification.style.animation = 'fadeIn 0.3s ease-out';
                    
                    let actionText = action === 'kill' ? 'terminated' : 
                                     (action === 'pause' ? 'paused' : 
                                     (action === 'resume' ? 'resumed' : 'updated'));
                    
                    notification.innerHTML = DOMPurify.sanitize(`✅ Successfully ${actionText} process ${pid}`);
                    
                    document.body.appendChild(notification);
                    setTimeout(() => {
                        notification.style.animation = 'fadeOut 0.3s ease-out';
                        setTimeout(() => notification.remove(), 300);
                    }, 2000);

                    ipcRenderer.send('refresh-processes');
                } else {
                    const notification = document.createElement('div');
                    notification.style.position = 'fixed';
                    notification.style.bottom = '20px';
                    notification.style.right = '20px';
                    notification.style.backgroundColor = '#fee2e2';
                    notification.style.color = '#991b1b';
                    notification.style.padding = '12px 20px';
                    notification.style.borderRadius = '8px';
                    notification.style.boxShadow = '0 2px 4px rgba(0,0,0,0.1)';
                    notification.style.animation = 'fadeIn 0.3s ease-out';
                    notification.innerHTML = DOMPurify.sanitize(`❌ Failed to ${action} process ${pid}: ${escapeHTML(error)}`);
                    
                    document.body.appendChild(notification);
                    setTimeout(() => {
                        notification.style.animation = 'fadeOut 0.3s ease-out';
                        setTimeout(() => notification.remove(), 300);
                    }, 3000);
                }
            });
        }

        document.addEventListener('click', (event) => {
            if (!event.target.closest('.dropdown-menu') && !event.target.closest('.action-button')) {
                document.querySelectorAll('.dropdown-menu').forEach(menu => {
                    document.body.removeChild(menu);
                });
            }
        });

        document.getElementById('groupButton').addEventListener('click', () => {
            isGrouped = !isGrouped;
            const button = document.getElementById('groupButton');
            button.classList.toggle('button-primary');
            button.innerHTML = isGrouped ? '<span>📊</span> Ungroup' : '<span>📊</span> Group Processes';
            
            const mainTable = document.querySelector('table.process-table');
            if (mainTable) {
                mainTable.classList.toggle('grouped-mode', isGrouped);
            }
            
            trackedData.history.clear();
            trackedData.colors.clear();
            trackedData.hidden.clear();
            colorIndex = 0;
            
            ipcRenderer.send('refresh-processes');
        });

        function addGroupingMethodSelector() {
            const controlsContainer = document.getElementById('groupButton').parentElement;
            
            if (document.getElementById('groupingMethod')) return;
            
            const selectorContainer = document.createElement('div');
            selectorContainer.className = 'selector-container';
            selectorContainer.style.display = 'inline-block';
            selectorContainer.style.marginLeft = '10px';
            
            const selector = document.createElement('select');
            selector.id = 'groupingMethod';
            selector.className = 'grouping-method-selector';
            selector.innerHTML = DOMPurify.sanitize(`
                <option value="name">Group by Name</option>
                <option value="ppid">Group by PPID</option>
            `);
            
            selector.addEventListener('change', () => {
                if (isGrouped) {
                    ipcRenderer.send('refresh-processes');
                }
            });
            
            selectorContainer.appendChild(selector);
            controlsContainer.appendChild(selectorContainer);
        }
        
        addGroupingMethodSelector();

        document.getElementById('focusModeButton').addEventListener('click', () => {
            isFocusMode = !isFocusMode;
            const button = document.getElementById('focusModeButton');
            button.classList.toggle('button-primary');
            document.querySelector('.process-table').classList.toggle('focus-mode');
            
            if (!isFocusMode) {
                // Reset niceness to 0 for all processes when focus mode is disabled
                const processRows = document.querySelectorAll('.process-row');
                processRows.forEach(row => {
                    const pid = parseInt(row.dataset.pid);
                    if (pid) {
                        ipcRenderer.send('process-action', {
                            action: 'niceness',
                            pid: pid,
                            niceness: 0
                        });
                    }
                });
            }
            
            ipcRenderer.send('refresh-processes');
        });

        function getProcessIcon(name) {
            const iconMap = {
                'chrome': '🌐',
                'firefox': '🦊',
                'safari': '🧭',
                'terminal': '💻',
                'iterm': '💻',
                'finder': '📁',
                'mail': '📧',
                'calendar': '📅',
                'music': '🎵',
                'photos': '📸',
                'messages': '💬',
                'facetime': '📹',
                'notes': '📝',
                'calculator': '🧮',
                'system': '⚙️',
                'helper': '🔧',
                'agent': '👤',
                'daemon': '👾',
                'service': '🔄',
                'update': '⬆️',
                'installer': '📦',
                'dock': '🚀',
                'finder': '📁',
                'spotlight': '🔍',
                'activity': '📊',
                'preferences': '⚙️',
                'audio': '🔊',
                'video': '🎥',
                'print': '🖨️',
                'network': '🌐',
                'bluetooth': '📶',
                'wifi': '📡',
                'backup': '💾',
                'time': '⏰',
                'keyboard': '⌨️',
                'mouse': '🖱️',
                'display': '🖥️',
                'graphics': '🎨',
                'security': '🔒',
                'login': '🔑',
                'crash': '💥',
                'report': '📋',
                'sync': '🔄',
                'cloud': '☁️',
                'download': '⬇️',
                'upload': '⬆️',
                'cache': '📦',
                'temp': '🗑️',
                'log': '📝',
                'script': '📜',
                'default': '📱'
            };

            const lowerName = name.toLowerCase();
            
            for (const [key, emoji] of Object.entries(iconMap)) {
                if (lowerName.includes(key)) {
                    return emoji;
                }
            }

            return iconMap.default;
        }

        let processHistory = new Map();
        const IDLE_DETECTION_WINDOW = 30000; 
        const SYSTEM_PROCESSES = [
            'systemd', 'init', 'kworker', 'kthread', 'avahi', 'dbus', 'launchd',
            'sshd', 'cupsd', 'cron', 'udevd', 'NetworkManager', 'wpa_supplicant',
            'bluetoothd', 'polkitd', 'X', 'gdm', 'lightdm', 'watchdog',
            'kernel', 'mds', 'mds_stores', 'WindowServer', 'dock', 'Finder',
            'loginwindow', 'cfprefsd', 'secd', 'securityd', 'coreservicesd',
            'mdworker', 'distnoted', 'notifyd', 'lsd', 'usbd', 'dasd',
            'configd', 'opendirectoryd', 'powerd', 'tccd', 'locationd'
        ];
        const WHITELISTED_PROCESSES = [
            'terminal', 'iterm', 'finder', 'explorer', 'shell', 'bash', 'zsh',
            'spotlight', 'activity', 'siri', 'dock', 'menu', 'taskbar',
            'console', 'taskmanager', 'windowmanager', 'xterm'
        ];

        function average(values) {
            return values.reduce((sum, val) => sum + val, 0) / values.length;
        }

        function standardDeviation(values, avg) {
            const squareDiffs = values.map(value => {
                const diff = value - avg;
                return diff * diff;
            });
            const avgSquareDiff = average(squareDiffs);
            return Math.sqrt(avgSquareDiff);
        }

        function isSystemProcess(process) {
            // Check for critical system processes by PID
            if (process.pid <= 10) return true;
            
            // Check by name
            const lname = process.name.toLowerCase();
            return SYSTEM_PROCESSES.some(pattern => 
                lname.includes(pattern.toLowerCase()) || 
                (process.command && process.command.toLowerCase().includes(pattern.toLowerCase())));
        }

        function isWhitelistedProcess(process) {
            const lname = process.name.toLowerCase();
            return WHITELISTED_PROCESSES.some(pattern => 
                lname.includes(pattern.toLowerCase()));
        }

        function checkStarterApps(processes) {
            const now = Date.now();
            const currentPids = new Set(processes.map(p => p.pid));
            
            // First, remove warnings for processes that no longer exist
            document.querySelectorAll('.starter-app-warning').forEach(warning => {
                const pid = parseInt(warning.getAttribute('data-pid'));
                if (!currentPids.has(pid)) {
                    removeWarning(warning);
                }
            });
            
            processes.forEach(process => {
                if (!processHistory.has(process.pid)) {
                    processHistory.set(process.pid, {
                        samples: [],
                        avgCpu: process.cpu,
                        stdDevCpu: 0,
                        avgMemory: process.memory,
                        stdDevMemory: 0,
                        lastSeen: now,
                        idleSince: null,
                        name: process.name,
                        command: process.command
                    });
                }
                
                const history = processHistory.get(process.pid);
                history.lastSeen = now;
                history.name = process.name;
                history.command = process.command;
                
                history.samples.push({
                    cpu: process.cpu,
                    memory: process.memory,
                    timestamp: now
                });
                
                const MAX_HISTORY_AGE = 1 * 60 * 1000; // 1 minute (reduced from 5 minutes)
                history.samples = history.samples.filter(s => now - s.timestamp < MAX_HISTORY_AGE);
                
                // Reduce the required samples for faster detection
                if (history.samples.length >= 3) { // Reduced from 5 to 3
                    const cpuValues = history.samples.map(s => s.cpu);
                    history.avgCpu = average(cpuValues);
                    history.stdDevCpu = standardDeviation(cpuValues, history.avgCpu);
                    
                    const memValues = history.samples.map(s => s.memory);
                    history.avgMemory = average(memValues);
                    history.stdDevMemory = standardDeviation(memValues, history.avgMemory);
                }
            });
            
            // Clean up process history for processes that no longer exist
            processHistory.forEach((history, pid) => {
                if (!currentPids.has(pid)) {
                    processHistory.delete(pid);
                }
            });
            
            const MAX_PROCESS_AGE = 3 * 60 * 1000; // 3 minutes (reduced from 10 minutes)
            processHistory.forEach((history, pid) => {
                if (now - history.lastSeen > MAX_PROCESS_AGE) {
                    processHistory.delete(pid);
                }
            });
            
            processes.forEach(process => {
                if (ignoredIdlePIDs.has(process.pid)) {
                    return;
                }
                
                if (isSystemProcess(process) || isWhitelistedProcess(process)) {
                    return;
                }
                
                const history = processHistory.get(process.pid);
                if (!history || history.samples.length < 3) { // Reduced from 5 to 3
                    return; // we do not have enough history to make a determination
                }
                
                if (history.avgCpu > 0.2) { // Reduced from 1.0 to 0.2 for testing
                    // Make the idle detection more sensitive
                    const isLowCpu = process.cpu < Math.max(0.1, history.avgCpu - history.stdDevCpu); // Reduced from 2*stdDev to 1*stdDev
                    
                    if (isLowCpu) {
                        if (!history.idleSince) {
                            history.idleSince = now;
                        } else if (now - history.idleSince > 10000) { // Reduced from 30000 to 10000 (10 seconds)
                            showStarterAppWarning(process.pid, process.name);
                        }
                    } else {
                        history.idleSince = null;
                    }
                }
            });
        }
        function showStarterAppWarning(pid, name) {
            if (!document.querySelector('.tab-content#processes').classList.contains('active')) {
                return;
            }

            // Check if process still exists in current process list
            ipcRenderer.invoke('check-process-exists', pid).then(exists => {
                if (!exists) {
                    return; // Don't show warning for processes that no longer exist
                }
                
                const existingWarning = document.querySelector(`.starter-app-warning[data-pid="${pid}"]`);
                if (existingWarning) {
                    existingWarning.remove();
                }
    
                let detailsText = '';
                const history = processHistory.get(pid);
                if (history) {
                    const avgCpuText = history.avgCpu.toFixed(1) + '%';
                    const currentCpuText = history.samples[history.samples.length - 1]?.cpu.toFixed(1) + '%' || 'N/A';
                    const idleTime = history.idleSince ? Math.floor((Date.now() - history.idleSince) / 1000) : 0;
                    
                    detailsText = `
                        <div class="warning-details">
                            <p>Normal CPU: ${avgCpuText} | Current: ${currentCpuText} | Idle for: ${idleTime}s</p>
                        </div>
                    `;
                }
    
                const warning = document.createElement('div');
                warning.className = 'starter-app-warning';
                warning.setAttribute('data-pid', pid);
                warning.innerHTML = DOMPurify.sanitize(`
                    <div class="warning-header">
                        ⚠️ ${escapeHTML(name)} (PID: ${pid}) appears to be idle 
                    </div>
                    ${detailsText}
                    <div class="warning-actions">
                        <button class="button button-primary" data-command="terminate" data-pid="${pid}">Terminate</button>
                        <button class="button button-secondary" data-command="ignore">Ignore</button>
                        <button class="button button-secondary" data-command="ignore-always" data-pid="${pid}">Always Ignore</button>
                    </div>
                `);
                document.getElementById('starterAppWarnings').appendChild(warning);
            });
        }

        function removeWarning(warningElement) {
            warningElement.classList.add('removing');
            warningElement.addEventListener('animationend', () => {
                warningElement.remove();
            });
        }

        async function terminateStarterApp(pid, buttonElement) {
            buttonElement.disabled = true;
            buttonElement.innerHTML = DOMPurify.sanitize('⏳ Terminating...');
            
            // First check if the process still exists
            const exists = await ipcRenderer.invoke('check-process-exists', pid);
            if (!exists) {
                const warningElement = buttonElement.closest('.starter-app-warning');
                warningElement.style.backgroundColor = '#dcfce7';
                warningElement.innerHTML = DOMPurify.sanitize('✅ Process already terminated');
                setTimeout(() => {
                    warningElement.remove();
                }, 2000);
                return;
            }
            
            ipcRenderer.send('process-action', {
                action: 'kill',
                pid: pid
            });

            ipcRenderer.once(`process-action-result-${pid}`, (event, { success, error }) => {
                const warningElement = buttonElement.closest('.starter-app-warning');
                
                if (success) {
                    warningElement.style.backgroundColor = '#dcfce7';
                    warningElement.innerHTML = DOMPurify.sanitize('✅ Process terminated successfully');
                    setTimeout(() => {
                        warningElement.remove();
                    }, 2000);
                } else {
                    buttonElement.disabled = false;
                    buttonElement.innerHTML = DOMPurify.sanitize('Retry Termination');
                    warningElement.style.backgroundColor = '#fee2e2';
                    
                    const errorContainer = document.createElement('div');
                    errorContainer.style.marginTop = '12px';
                    errorContainer.style.padding = '8px';
                    errorContainer.style.backgroundColor = '#fef2f2';
                    errorContainer.style.borderRadius = '4px';
                    
                    const errorMsg = document.createElement('div');
                    errorMsg.style.color = '#991b1b';
                    errorMsg.style.fontSize = '0.9em';
                    errorMsg.style.display = 'flex';
                    errorMsg.style.alignItems = 'center';
                    errorMsg.style.gap = '8px';
                    
                    errorMsg.innerHTML = DOMPurify.sanitize(`
                        <span style="font-size: 1.2em">⚠️</span>
                        <span>${escapeHTML(error || 'Process action failed')}</span>
                    `);
                    
                    const helpText = document.createElement('div');
                    helpText.style.color = '#64748b';
                    helpText.style.fontSize = '0.8em';
                    helpText.style.marginTop = '8px';
                    helpText.style.marginLeft = '28px';
                    helpText.textContent = 'Note: Some system processes cannot be terminated as they are essential for system operation.';
                    
                    errorContainer.appendChild(errorMsg);
                    errorContainer.appendChild(helpText);
                    
                    const existingError = warningElement.querySelector('.error-container');
                    if (existingError) {
                        existingError.remove();
                    }
                    
                    errorContainer.className = 'error-container';
                    warningElement.appendChild(errorContainer);
                }
            });
        }

        let lastGroupedProcesses = null;

        function groupProcesses(processes) {
            const groups = new Map();
            const groupingMethod = document.getElementById('groupingMethod')?.value || 'name';
            
            if (groupingMethod === 'name') {
                // Name-based grouping (existing logic)
                processes.forEach(process => {
                    const appName = process.name.split('.')[0]; // Basic app name extraction
                    if (!groups.has(appName)) {
                        groups.set(appName, {
                            name: appName,
                            processes: [],
                            totalCpu: 0,
                            totalMemory: 0,
                            icon: process.iconPath // Use the icon path from the process
                        });
                    }
                    
                    const group = groups.get(appName);
                    group.processes.push(process);
                    group.totalCpu += process.cpu;
                    group.totalMemory += process.memory;
                });
            } else if (groupingMethod === 'ppid') {
                // PPID-based grouping
                const processMap = new Map(); 
                processes.forEach(process => {
                    processMap.set(process.pid, process);
                });
                
                // Second pass: group by PPID
                processes.forEach(process => {
                    if (!process.ppid || process.ppid === 0 || !processMap.has(process.ppid)) {
                        const groupId = `pid-${process.pid}`;
                        if (!groups.has(groupId)) {
                            groups.set(groupId, {
                                name: process.name,
                                pid: process.pid,
                                processes: [],
                                totalCpu: 0,
                                totalMemory: 0,
                                icon: process.iconPath
                            });
                        }
                        const group = groups.get(groupId);
                        group.processes.push(process);
                        group.totalCpu += process.cpu;
                        group.totalMemory += process.memory;
                    } else {
                        const parentPid = process.ppid;
                        const groupId = `pid-${parentPid}`;
                        if (!groups.has(groupId)) {
                            const parentProcess = processMap.get(parentPid);
                            groups.set(groupId, {
                                name: parentProcess ? parentProcess.name : `PID ${parentPid}`,
                                pid: parentPid,
                                processes: [],
                                totalCpu: 0,
                                totalMemory: 0,
                                icon: parentProcess ? parentProcess.iconPath : null
                            });
                        }
                        const group = groups.get(groupId);
                        group.processes.push(process);
                        group.totalCpu += process.cpu;
                        group.totalMemory += process.memory;
                    }
                });
            }
            
            lastGroupedProcesses = groups; // groups is a Map or Array of groups
            return groups;
        }

        function renderGroupedProcesses(groups) {
            const tbody = document.getElementById('processList');
            tbody.innerHTML = DOMPurify.sanitize('');
            
            const groupingMethod = document.getElementById('groupingMethod')?.value || 'name';
            
            groups.forEach(group => {
                const groupContainer = document.createElement('div');
                groupContainer.className = 'group-container';
                
                const groupHeader = document.createElement('div');
                groupHeader.className = 'group-header';
                
                // Create icon element with fallback to emoji
                let iconHtml = '';
                iconHtml = `<div class="group-icon-placeholder">${getProcessIcon(group.name)}</div>`;
                const titleInfo = groupingMethod === 'ppid' && group.pid 
                    ? `${escapeHTML(group.name)} (Parent PID: ${group.pid})` 
                    : group.name;
                
                // Remove priority control and button from group header
                const priorityControl = '';
                
                groupHeader.innerHTML = DOMPurify.sanitize(`
                    ${iconHtml}
                    <span class="group-title">${escapeHTML(titleInfo)}</span>
                    <span class="group-stats">
                        Processes: ${group.processes.length} | 
                        CPU: ${group.totalCpu.toFixed(1)}% | 
                        Memory: ${formatBytes(group.totalMemory)}
                    </span>
                    <button class="action-button group-action-button" data-command="group-actions" data-group="${escapeHTML(group.name)}">⋮</button>
                `);
                
                const processTable = document.createElement('table');
                processTable.className = 'process-table group-process-table';
                
                // Filter processes based on focus mode
                const filteredProcesses = isFocusMode 
                    ? group.processes.filter(process => process.cpu > 5)
                    : group.processes;
                
                if (filteredProcesses.length === 0 && isFocusMode) {
                    return; // Skip this group if no processes meet the focus criteria
                }
                
                if (groupingMethod === 'ppid') {
                    processTable.innerHTML = sanitizeTable(`
                        <tbody>
                            ${filteredProcesses.map(process => {
                                const isParent = process.pid === group.pid;
                                const rowClass = isParent ? 'process-row parent-process' : 'process-row child-process';
                                return `
                                    <tr class="${rowClass} ${isFocusMode ? 'focused' : ''}" data-pid="${process.pid}">
                                        <td>${process.pid}</td>
                                        <td>${escapeHTML(isParent ? process.name + ' (Parent)' : process.name)}</td>
                                        <td>${process.cpu.toFixed(1)}%</td>
                                        <td>${formatBytes(process.memory)}</td>
                                        <td>${escapeHTML(process.state)}</td>
                                        <td>${process.niceness !== undefined ? process.niceness : ''}</td>
                                        <td class="actions-cell">
                                            <button class="action-button" data-command="actions" data-pid="${process.pid}">⋮</button>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    `);
                } else {
                    processTable.innerHTML = sanitizeTable(`
                        <tbody>
                            ${filteredProcesses.map(process => `
                                <tr class="process-row ${isFocusMode ? 'focused' : ''}" data-pid="${process.pid}">
                                    <td>${process.pid}</td>
                                    <td>${escapeHTML(process.name)}</td>
                                    <td>${process.cpu.toFixed(1)}%</td>
                                    <td>${formatBytes(process.memory)}</td>
                                    <td>${escapeHTML(process.state)}</td>
                                    <td>${process.niceness !== undefined ? process.niceness : ''}</td>
                                    <td class="actions-cell">
                                        <button class="action-button" data-command="actions" data-pid="${process.pid}">⋮</button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    `);
                }
                
                groupContainer.appendChild(groupHeader);
                groupContainer.appendChild(processTable);
                tbody.appendChild(groupContainer);
            });
        }

        function showNicenessPrompt(pid) {
            // Remove any existing dropdowns
            document.querySelectorAll('.dropdown-menu').forEach(menu => {
                document.body.removeChild(menu);
            });

            const modal = document.getElementById('nicenessModal');
            const input = document.getElementById('nicenessInput');
            const okBtn = document.getElementById('nicenessOk');
            const cancelBtn = document.getElementById('nicenessCancel');
            const errorDiv = document.getElementById('nicenessError');

            input.value = '';
            errorDiv.textContent = '';
            modal.style.display = 'flex';

            input.focus();

            function closeModal() {
                modal.style.display = 'none';
                okBtn.onclick = null;
                cancelBtn.onclick = null;
            }

            okBtn.onclick = function() {
                const nicenessInt = input.value.trim() === '' ? NaN : Number(input.value);
                if (!Number.isInteger(nicenessInt) || nicenessInt < -20 || nicenessInt > 19) {
                    errorDiv.textContent = "Invalid niceness value. Must be between -20 and 19.";
                    return;
                }
                closeModal();
                for (const id of (Array.isArray(pid) ? pid : [pid])) ipcRenderer.send('process-action', { action: 'niceness', pid: id, niceness: nicenessInt });
                // ... (keep your notification code here)
            };

            cancelBtn.onclick = closeModal;
        }

        function ignoreAllIdles() {
            const warnings = document.querySelectorAll('.starter-app-warning');
            warnings.forEach(warning => {
                warning.classList.add('removing');
                warning.addEventListener('animationend', () => {
                    warning.remove();
                });
                // Add PID to ignored set
                const pid = warning.getAttribute('data-pid');
                if (pid) ignoredIdlePIDs.add(Number(pid));
            });
            // Clear all starter app timers
            starterAppTimers.clear();
        }

        let ignoredIdlePIDs = new Set();


        function showGroupActions(event, groupName) {
            event.stopPropagation();
            
            const groupContainer = event.target.closest('.group-container');
            const processPids = Array.from(groupContainer.querySelectorAll('.process-row'))
                .map(row => parseInt(row.dataset.pid));
            
            if (processPids.length === 0) {
                return;
            }
            
            document.querySelectorAll('.dropdown-menu').forEach(menu => {
                document.body.removeChild(menu);
            });
            
            const dropdown = document.createElement('div');
            dropdown.className = 'dropdown-menu group-dropdown';
            
            for (const [action, label] of [['kill', 'Terminate group'], ['pause', 'Pause group'], ['resume', 'Resume group'], ['niceness', 'Change priority']]) {
                const item = document.createElement('button');
                item.className = 'dropdown-item';
                item.textContent = `${label} (${processPids.length})`;
                item.addEventListener('click', () => {
                    if (action === 'niceness') showNicenessPrompt(processPids);
                    else handleGroupAction(action, processPids, groupName);
                });
                dropdown.append(item);
            }
            const button = event.currentTarget;
            const rect = button.getBoundingClientRect();
            
            document.body.appendChild(dropdown);
            
            dropdown.style.display = 'block';
            dropdown.style.left = `${rect.right + 5}px`;
            dropdown.style.top = `${rect.top}px`;

            const dropdownRect = dropdown.getBoundingClientRect();
            if (dropdownRect.right > window.innerWidth) {
                dropdown.style.left = `${rect.left - dropdownRect.width - 5}px`;
            }
            if (dropdownRect.bottom > window.innerHeight) {
                dropdown.style.top = `${rect.bottom - dropdownRect.height}px`;
            }
        }

        function handleGroupAction(action, pids, groupName, defaultNiceness = null) {
            
            document.querySelectorAll('.dropdown-menu').forEach(menu => {
                if (document.body.contains(menu)) {
                    document.body.removeChild(menu);
                }
            });

            if (action === 'niceness') {
                const nicenessValue = defaultNiceness !== null ? defaultNiceness : prompt("Enter nice value for all processes (-20 to 19):", "0");
                if (nicenessValue === null) return;
                
                const niceNum = parseInt(nicenessValue);
                if (isNaN(niceNum) || niceNum < -20 || niceNum > 19) {
                    alert("Invalid nice value. Must be between -20 and 19.");
                    return;
                }
                
                let successCount = 0;
                let failCount = 0;
                
                pids.forEach(pid => {
                    ipcRenderer.send('process-action', {
                        action: 'niceness',
                        pid: pid,
                        niceness: niceNum
                    });
                    
                    ipcRenderer.once(`process-action-result-${pid}`, (event, { success, error }) => {
                        if (success) {
                            successCount++;
                        } else {
                            failCount++;
                            console.error(`Failed to set niceness for process ${pid}: ${escapeHTML(error)}`);
                        }
                        
                        if (successCount + failCount === pids.length) {
                            showGroupActionNotification(
                                successCount > 0, 
                                'niceness', 
                                successCount, 
                                groupName, 
                                failCount
                            );
                            
                            // Force a refresh of the process list
                            ipcRenderer.send('refresh-processes');
                            
                            // Additional refresh after a short delay to ensure changes are reflected
                            setTimeout(() => {
                                ipcRenderer.send('refresh-processes');
                            }, 500);
                        }
                    });
                });
                return;
            }

            const confirmMsg = `Are you sure you want to ${action} all ${pids.length} processes in group "${groupName}"?`;
            if (!confirm(confirmMsg)) {
                return;
            }
            
            let successCount = 0;
            let failCount = 0;
            
            pids.forEach((pid, index) => {
                ipcRenderer.send('process-action', {
                    action,
                    pid: pid
                });
                
                ipcRenderer.once(`process-action-result-${pid}`, (event, { success, error }) => {
                    if (success) {
                        successCount++;
                    } else {
                        failCount++;
                        console.error(`Failed to ${action} process ${pid}: ${escapeHTML(error)}`);
                    }
                    
                    if (successCount + failCount === pids.length) {
                        showGroupActionNotification(
                            successCount > 0, 
                            action, 
                            successCount, 
                            groupName, 
                            failCount
                        );
                        
                        ipcRenderer.send('refresh-processes');
                    }
                });
            });
        }

        function showGroupActionNotification(success, action, count, groupName, failCount = 0) {
            const notification = document.createElement('div');
            notification.style.position = 'fixed';
            notification.style.bottom = '20px';
            notification.style.right = '20px';
            notification.style.padding = '12px 20px';
            notification.style.borderRadius = '8px';
            notification.style.boxShadow = '0 2px 4px rgba(0,0,0,0.1)';
            notification.style.animation = 'fadeIn 0.3s ease-out';
            
            if (success) {
                notification.style.backgroundColor = '#dcfce7';
                notification.style.color = '#166534';
                let actionText = action === 'kill' ? 'terminated' : 
                                (action === 'pause' ? 'paused' : 
                                (action === 'resume' ? 'resumed' : 'updated'));
                
                let message = `✅ Successfully ${actionText} ${count} processes in group "${groupName}"`;
                if (failCount > 0) {
                    message += ` (${failCount} failed)`;
                }
                notification.textContent = message;
            } else {
                notification.style.backgroundColor = '#fee2e2';
                notification.style.color = '#991b1b';
                notification.textContent = `Action failed for group ${groupName}`;
            }
            
            document.body.appendChild(notification);
            setTimeout(() => {
                notification.style.animation = 'fadeOut 0.3s ease-out';
                setTimeout(() => notification.remove(), 300);
            }, 3000);
        }

        function ignoreProcessPermanently(pid) { // this is for the idle detection
            ignoredIdlePIDs.add(pid);
            
            const warningElement = document.querySelector(`.starter-app-warning[data-pid="${pid}"]`);
            if (warningElement) {
                removeWarning(warningElement);
            }
            
            if (processHistory.has(pid)) {
                const history = processHistory.get(pid);
                history.idleSince = null;
            }
            
            const notification = document.createElement('div');
            notification.style.position = 'fixed';
            notification.style.bottom = '20px';
            notification.style.right = '20px';
            notification.style.backgroundColor = '#dcfce7';
            notification.style.color = '#166534';
            notification.style.padding = '12px 20px';
            notification.style.borderRadius = '8px';
            notification.style.boxShadow = '0 2px 4px rgba(0,0,0,0.1)';
            notification.style.animation = 'fadeIn 0.3s ease-out';
            notification.innerHTML = DOMPurify.sanitize(`✅ Process ${pid} will be ignored for idle detection`);
            
            document.body.appendChild(notification);
            setTimeout(() => {
                notification.style.animation = 'fadeOut 0.3s ease-out';
                setTimeout(() => notification.remove(), 300);
            }, 2000);
        }

        function adjustGroupPriority(groupName, pids, delta) {
            const input = event.target.parentElement.querySelector('input');
            const currentValue = parseInt(input.value);
            const newValue = Math.max(-20, Math.min(19, currentValue + delta));
            input.value = newValue;
            setGroupPriority(groupName, pids, newValue);
        }

        function setGroupPriority(groupName, pids, value) {
            const niceNum = parseInt(value);
            if (isNaN(niceNum) || niceNum < -20 || niceNum > 19) {
                return;
            }
            
            let successCount = 0;
            let failCount = 0;
            
            pids.forEach(pid => {
                ipcRenderer.send('process-action', {
                    action: 'niceness',
                    pid: pid,
                    niceness: niceNum
                });
                
                ipcRenderer.once(`process-action-result-${pid}`, (event, { success, error }) => {
                    if (success) {
                        successCount++;
                    } else {
                        failCount++;
                        console.error(`Failed to set niceness for process ${pid}: ${escapeHTML(error)}`);
                    }
                    
                    if (successCount + failCount === pids.length) {
                        showGroupActionNotification(
                            successCount > 0, 
                            'niceness', 
                            successCount, 
                            groupName, 
                            failCount
                        );
                        
                        ipcRenderer.send('refresh-processes');
                    }
                });
            });
        }

        function handlePriorityKeydown(event, groupName, pids) {
            if (event.key === 'ArrowUp') {
                event.preventDefault();
                adjustGroupPriority(groupName, pids, 1);
            } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                adjustGroupPriority(groupName, pids, -1);
            }
        }

        function togglePriorityControl(groupId) {
            const control = document.getElementById(`priority-control-${groupId}`);
            if (control) {
                control.classList.toggle('visible');
                
                // If we're showing the control, focus the input
                if (control.classList.contains('visible')) {
                    const input = control.querySelector('input');
                    if (input) {
                        input.focus();
                    }
                }
            }
        }

        // Add click outside listener to hide priority controls
        document.addEventListener('click', (event) => {
            if (!event.target.closest('.priority-control') && !event.target.closest('.priority-button')) {
                document.querySelectorAll('.priority-control.visible').forEach(control => {
                    control.classList.remove('visible');
                });
            }
        });

        // Helper to get the most common priority in a group for default value
        function groupPriors(pids) {
            // This will be replaced at runtime, so just return 0 for now
            return 0;
        }

        function toggleDropdownPriorityControl(item, groupId, pids, defaultValue) {
            event.stopPropagation();
            // Hide all other dropdown priority controls
            document.querySelectorAll('.dropdown-menu .priority-control').forEach(ctrl => ctrl.classList.remove('visible'));
            // Show this one
            const control = document.getElementById(`dropdown-priority-control-${groupId}`);
            if (control) {
                control.classList.toggle('visible');
                if (control.classList.contains('visible')) {
                    const input = control.querySelector('input');
                    if (input) {
                        input.value = defaultValue;
                        input.focus();
                    }
                }
            }
        }

        function adjustGroupPriorityDropdown(groupName, pids, delta, btn) {
            const input = btn.parentElement.querySelector('input');
            const currentValue = parseInt(input.value);
            const newValue = Math.max(-20, Math.min(19, currentValue + delta));
            input.value = newValue;
            setGroupPriorityDropdown(groupName, pids, newValue);
        }
        function setGroupPriorityDropdown(groupName, pids, value) {
            const niceNum = parseInt(value);
            if (isNaN(niceNum) || niceNum < -20 || niceNum > 19) {
                return;
            }
            let successCount = 0;
            let failCount = 0;
            pids.forEach(pid => {
                ipcRenderer.send('process-action', {
                    action: 'niceness',
                    pid: pid,
                    niceness: niceNum
                });
                ipcRenderer.once(`process-action-result-${pid}`, (event, { success, error }) => {
                    if (success) {
                        successCount++;
                    } else {
                        failCount++;
                        console.error(`Failed to set niceness for process ${pid}: ${escapeHTML(error)}`);
                    }
                    if (successCount + failCount === pids.length) {
                        showGroupActionNotification(
                            successCount > 0, 
                            'niceness', 
                            successCount, 
                            groupName, 
                            failCount
                        );
                        ipcRenderer.send('refresh-processes');
                    }
                });
            });
        }
        function handlePriorityKeydownDropdown(event, groupName, pids, input) {
            if (event.key === 'ArrowUp') {
                event.preventDefault();
                adjustGroupPriorityDropdown(groupName, pids, 1, input);
            } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                adjustGroupPriorityDropdown(groupName, pids, -1, input);
            }
        }

// Fixed command routing; no eval, inline JavaScript, or metadata-derived code.
document.addEventListener('click', event => {
    const button = event.target.closest('[data-command]');
    if (!button) return;
    const pid = Number(button.dataset.pid);
    const wrapped = { stopPropagation: () => event.stopPropagation(), target: button, currentTarget: button };
    switch (button.dataset.command) {
        case 'actions': showActions(wrapped, pid); break;
        case 'group-actions': showGroupActions(wrapped, button.dataset.group); break;
        case 'untrack': untrackProcess(pid); break;
        case 'untrack-group': untrackGroup(button.dataset.group); break;
        case 'terminate': terminateStarterApp(pid, button); break;
        case 'ignore': removeWarning(button.closest('.starter-app-warning')); break;
        case 'ignore-always': ignoreProcessPermanently(pid); break;
        case 'ignore-all': ignoreAllIdles(); break;
    }
});
