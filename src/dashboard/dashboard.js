/**
 * 🖥️ MOA DASHBOARD CLIENT
 * 
 * Real-time dashboard for monitoring MoA experiments
 */

class MoADashboard {
    constructor() {
        this.ws = null;
        this.data = null;
        this.charts = {};
        this.reconnectInterval = null;
        this.maxLogs = 100;
        
        this.initializeWebSocket();
        this.initializeCharts();
        this.setupEventHandlers();
    }

    initializeWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        
        try {
            this.ws = new WebSocket(wsUrl);
            
            this.ws.onopen = () => {
                console.log('🔗 Connected to dashboard server');
                this.updateConnectionStatus(true);
                if (this.reconnectInterval) {
                    clearInterval(this.reconnectInterval);
                    this.reconnectInterval = null;
                }
            };
            
            this.ws.onmessage = (event) => {
                try {
                    const message = JSON.parse(event.data);
                    this.handleMessage(message);
                } catch (error) {
                    console.error('❌ Failed to parse message:', error);
                }
            };
            
            this.ws.onclose = () => {
                console.log('🔗 Disconnected from dashboard server');
                this.updateConnectionStatus(false);
                this.scheduleReconnect();
            };
            
            this.ws.onerror = (error) => {
                console.error('❌ WebSocket error:', error);
                this.updateConnectionStatus(false);
            };
            
        } catch (error) {
            console.error('❌ Failed to create WebSocket:', error);
            this.updateConnectionStatus(false);
            this.scheduleReconnect();
        }
    }

    scheduleReconnect() {
        if (this.reconnectInterval) return;
        
        this.reconnectInterval = setInterval(() => {
            console.log('🔄 Attempting to reconnect...');
            this.initializeWebSocket();
        }, 5000);
    }

    updateConnectionStatus(connected) {
        const status = document.getElementById('connectionStatus');
        if (connected) {
            status.textContent = '🟢 Connected';
            status.className = 'connection-status connected';
        } else {
            status.textContent = '🔴 Disconnected';
            status.className = 'connection-status disconnected';
        }
    }

    handleMessage(message) {
        if (message.type === 'initial' || message.type === 'update') {
            this.data = message.data;
            this.updateDashboard();
        }
    }

    updateDashboard() {
        if (!this.data) return;

        // Hide loading screen and show content
        document.getElementById('loadingScreen').style.display = 'none';
        document.getElementById('dashboardContent').style.display = 'block';

        this.updateCurrentExperiment();
        this.updatePerformanceMetrics();
        this.updateBudgetTracking();
        this.updateConditionChart();
        this.updateLogs();
        this.updateExperimentHistory();
        this.updateSystemStatus();
    }

    updateCurrentExperiment() {
        const currentExp = this.data.currentExperiment;
        const currentCard = document.getElementById('currentExperiment');
        
        if (currentExp) {
            currentCard.style.display = 'block';
            
            document.getElementById('currentProgress').textContent = `${currentExp.progress.toFixed(1)}%`;
            document.getElementById('progressFill').style.width = `${currentExp.progress}%`;
            document.getElementById('currentCondition').textContent = currentExp.currentCondition;
            document.getElementById('currentCombo').textContent = currentExp.currentCombo;
            document.getElementById('currentDifficulty').textContent = currentExp.currentDifficulty;
            
            // Add pulse animation to running experiment
            currentCard.classList.add('pulse');
        } else {
            currentCard.style.display = 'none';
        }
    }

    updatePerformanceMetrics() {
        const currentExp = this.data.currentExperiment;
        
        if (currentExp && currentExp.performance) {
            const perf = currentExp.performance;
            document.getElementById('avgDuration').textContent = `${perf.avgDurationMs.toFixed(0)}ms`;
            document.getElementById('avgTokens').textContent = perf.avgTokens.toFixed(0);
            document.getElementById('avgCost').textContent = `$${perf.avgCost.toFixed(4)}`;
            
            this.updatePerformanceChart(currentExp.recentEntries);
        } else {
            document.getElementById('avgDuration').textContent = '-';
            document.getElementById('avgTokens').textContent = '-';
            document.getElementById('avgCost').textContent = '-';
        }
    }

    updateBudgetTracking() {
        const experiments = this.data.experiments;
        const runningExp = experiments.find(e => e.status === 'running');
        
        if (runningExp) {
            const spent = runningExp.totalCost;
            const limit = runningExp.budgetLimit;
            const remaining = limit - spent;
            const percentage = (spent / limit) * 100;
            
            document.getElementById('totalSpent').textContent = `$${spent.toFixed(4)}`;
            document.getElementById('budgetLimit').textContent = `$${limit.toFixed(2)}`;
            document.getElementById('budgetRemaining').textContent = `$${remaining.toFixed(4)}`;
            document.getElementById('budgetProgress').style.width = `${Math.min(percentage, 100)}%`;
            
            // Change color based on budget usage
            const progressFill = document.getElementById('budgetProgress');
            if (percentage > 90) {
                progressFill.style.background = 'linear-gradient(90deg, #fc8181 0%, #f56565 100%)';
            } else if (percentage > 75) {
                progressFill.style.background = 'linear-gradient(90deg, #fbb042 0%, #f6ad55 100%)';
            } else {
                progressFill.style.background = 'linear-gradient(90deg, #4facfe 0%, #00f2fe 100%)';
            }
            
            this.updateBudgetChart(experiments);
        }
    }

    updateLogs() {
        const logsContainer = document.getElementById('logsContainer');
        const updates = this.data.realtimeUpdates || [];
        
        // Keep only recent updates
        const recentUpdates = updates.slice(-this.maxLogs);
        
        logsContainer.innerHTML = '';
        
        if (recentUpdates.length === 0) {
            logsContainer.innerHTML = '<div class="log-entry info"><span class="timestamp">[--:--:--]</span> No recent activity</div>';
            return;
        }
        
        recentUpdates.forEach(entry => {
            const logEntry = document.createElement('div');
            logEntry.className = `log-entry ${entry.success ? 'success' : 'error'}`;
            
            const timestamp = new Date(entry.timestamp).toLocaleTimeString();
            const status = entry.success ? '✅' : '❌';
            const duration = entry.totalDurationMs || 0;
            const cost = entry.estimatedCostUSD || 0;
            
            logEntry.innerHTML = `
                <span class="timestamp">[${timestamp}]</span>
                ${status} ${entry.promptId} [${entry.condition}/${entry.combo}] 
                ${duration}ms $${cost.toFixed(4)}
            `;
            
            logsContainer.appendChild(logEntry);
        });
        
        // Auto-scroll to bottom
        logsContainer.scrollTop = logsContainer.scrollHeight;
    }

    updateExperimentHistory() {
        const grid = document.getElementById('experimentsGrid');
        const experiments = this.data.experiments || [];
        
        grid.innerHTML = '';
        
        if (experiments.length === 0) {
            grid.innerHTML = '<div class="experiment-card"><div class="experiment-id">No experiments found</div><div class="experiment-meta">Start an experiment to see it here</div></div>';
            return;
        }
        
        experiments.forEach(exp => {
            const card = document.createElement('div');
            card.className = 'experiment-card';
            card.onclick = () => this.showExperimentDetails(exp.id);
            
            const statusIcon = exp.status === 'running' ? '🔄' : 
                             exp.status === 'completed' ? '✅' : '❌';
            
            const duration = exp.endTime ? 
                this.formatDuration(new Date(exp.endTime) - new Date(exp.startTime)) :
                'Running...';
            
            card.innerHTML = `
                <div class="experiment-id">${statusIcon} ${exp.id}</div>
                <div class="experiment-meta">
                    Started: ${new Date(exp.startTime).toLocaleString()}<br>
                    Progress: ${exp.completedPrompts}/${exp.totalPrompts} (${(exp.successRate * 100).toFixed(1)}%)<br>
                    Cost: $${exp.totalCost.toFixed(4)} / $${exp.budgetLimit}<br>
                    Duration: ${duration}
                </div>
            `;
            
            grid.appendChild(card);
        });
    }

    updateSystemStatus() {
        const badge = document.getElementById('systemStatus');
        const experiments = this.data.experiments || [];
        const runningCount = experiments.filter(e => e.status === 'running').length;
        
        if (runningCount > 0) {
            badge.textContent = `${runningCount} experiment${runningCount > 1 ? 's' : ''} running`;
        } else {
            badge.textContent = 'System idle';
        }
    }

    initializeCharts() {
        // Performance Chart
        const perfCtx = document.getElementById('performanceChart').getContext('2d');
        this.charts.performance = new Chart(perfCtx, {
            type: 'line',
            data: {
                labels: [],
                datasets: [{
                    label: 'Duration (ms)',
                    data: [],
                    borderColor: '#4facfe',
                    backgroundColor: 'rgba(79, 172, 254, 0.1)',
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: {
                        beginAtZero: true
                    }
                },
                plugins: {
                    legend: {
                        display: false
                    }
                }
            }
        });

        // Budget Chart
        const budgetCtx = document.getElementById('budgetChart').getContext('2d');
        this.charts.budget = new Chart(budgetCtx, {
            type: 'doughnut',
            data: {
                labels: ['Spent', 'Remaining'],
                datasets: [{
                    data: [0, 100],
                    backgroundColor: ['#fc8181', '#e2e8f0'],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom'
                    }
                }
            }
        });

        // Condition Chart
        const conditionCtx = document.getElementById('conditionChart').getContext('2d');
        this.charts.condition = new Chart(conditionCtx, {
            type: 'bar',
            data: {
                labels: ['baseline_single', 'moa_1l_vote', 'moa_1l_synth', 'moa_2l_vote_synth', 'moa_2l_synth_synth'],
                datasets: [{
                    label: 'Avg Duration (ms)',
                    data: [0, 0, 0, 0, 0],
                    backgroundColor: [
                        '#4facfe',
                        '#43e97b',
                        '#fa709a',
                        '#fee140',
                        '#764ba2'
                    ]
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: {
                        beginAtZero: true
                    }
                },
                plugins: {
                    legend: {
                        display: false
                    }
                }
            }
        });
    }

    updatePerformanceChart(recentEntries) {
        if (!recentEntries || recentEntries.length === 0) return;
        
        const chart = this.charts.performance;
        const labels = recentEntries.map((_, i) => `Entry ${i + 1}`);
        const data = recentEntries.map(entry => entry.totalDurationMs || 0);
        
        chart.data.labels = labels;
        chart.data.datasets[0].data = data;
        chart.update('none');
    }

    updateBudgetChart(experiments) {
        const runningExp = experiments.find(e => e.status === 'running');
        if (!runningExp) return;
        
        const spent = runningExp.totalCost;
        const remaining = runningExp.budgetLimit - spent;
        
        const chart = this.charts.budget;
        chart.data.datasets[0].data = [spent, Math.max(0, remaining)];
        chart.update('none');
    }

    updateConditionChart() {
        // This would need historical data to be meaningful
        // For now, just update with dummy data or latest experiment summary
        const chart = this.charts.condition;
        chart.update('none');
    }

    setupEventHandlers() {
        // Refresh button (if you add one)
        // Auto-refresh fallback
        setInterval(() => {
            if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
                this.fetchDataFallback();
            }
        }, 30000); // Fallback refresh every 30 seconds
    }

    async fetchDataFallback() {
        try {
            const response = await fetch('/api/data');
            if (response.ok) {
                this.data = await response.json();
                this.updateDashboard();
            }
        } catch (error) {
            console.warn('⚠️ Fallback data fetch failed:', error);
        }
    }

    formatDuration(ms) {
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        
        if (hours > 0) {
            return `${hours}h ${minutes % 60}m`;
        } else if (minutes > 0) {
            return `${minutes}m ${seconds % 60}s`;
        } else {
            return `${seconds}s`;
        }
    }

    showExperimentDetails(experimentId) {
        // Could open a modal or navigate to detailed view
        console.log('🔍 Show details for experiment:', experimentId);
        // For now, just log - could be expanded later
    }
}

// Initialize dashboard when page loads
document.addEventListener('DOMContentLoaded', () => {
    console.log('🎯 Initializing MoA Dashboard...');
    window.dashboard = new MoADashboard();
});
