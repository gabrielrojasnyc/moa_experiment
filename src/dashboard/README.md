# 🖥️ MoA Dashboard

Real-time web dashboard for monitoring Mixture-of-Agents experiments.

## Features

### 📊 **Real-time Monitoring**
- Live experiment progress tracking
- WebSocket-based updates
- Automatic reconnection on connection loss

### 📈 **Interactive Charts**
- Performance metrics over time
- Budget tracking with visual indicators
- Condition comparison charts
- Success rate visualization

### 💰 **Budget Management**
- Real-time spend tracking
- Budget utilization indicators
- Cost breakdown by model/condition
- Visual warnings for budget limits

### 📝 **Live Logging**
- Real-time experiment logs
- Color-coded success/error indicators
- Timestamp tracking
- Auto-scrolling log viewer

### 📚 **Experiment History**
- Complete experiment archive
- Status indicators (running/completed/failed)
- Quick experiment overview
- Clickable experiment details

## Quick Start

### 1. Start the Dashboard
```bash
# Default port 3000
npm run moa -- dashboard

# Custom port
npm run moa -- dashboard --port 8080

# Or directly
npm run dashboard
```

### 2. Open in Browser
```
http://localhost:3000
```

### 3. Run Experiments
```bash
# Run experiments to see live data
npm run moa -- run --budget 50 --max-prompts 5

# Or create demo data
npm run demo-dashboard
```

## Dashboard Components

### 🎯 **Current Experiment**
- Real-time progress bar
- Current condition/combo/difficulty
- Performance metrics
- Visual pulse animation for active experiments

### 📊 **Performance Charts**
- **Duration Chart**: Response time trends
- **Budget Chart**: Spend visualization (doughnut)
- **Condition Comparison**: Performance by experimental condition

### 💰 **Budget Tracker**
- Total spent vs. budget limit
- Remaining budget
- Percentage utilization
- Color-coded warnings (green → yellow → red)

### 📝 **Live Logs**
- Recent experiment entries
- Success/error indicators
- Timestamp and cost information
- Auto-scrolling with latest entries

### 📚 **Experiment History**
- All past experiments
- Status and completion information
- Cost and duration summaries
- Click to view details

## API Endpoints

The dashboard server provides REST API endpoints:

```
GET /api/data              # Complete dashboard data
GET /api/experiments       # List all experiments  
GET /api/experiment/:id    # Specific experiment details
GET /api/experiment/:id/logs # Experiment log entries
GET /health                # Server health check
```

## WebSocket Events

Real-time updates via WebSocket:

```javascript
{
  "type": "initial",     // Initial connection data
  "data": { ... }
}

{
  "type": "update",      // Real-time updates
  "data": { ... },
  "timestamp": "..."
}
```

## Architecture

### Backend (`dashboard-server.ts`)
- **Express.js** HTTP server
- **WebSocket** real-time communication
- **File watching** for log changes
- **JSON API** endpoints

### Frontend (`dashboard/`)
- **Vanilla JavaScript** for performance
- **Chart.js** for visualizations
- **WebSocket client** for real-time updates
- **Responsive design** for mobile/desktop

### Data Flow
```
Experiment → JSONL Logs → File Watcher → WebSocket → Dashboard
```

## Configuration

### Environment Variables
```bash
# Optional - for enhanced monitoring
export OPENROUTER_HTTP_REFERER="your-site.com"
```

### Port Configuration
```bash
# Default port
moa dashboard

# Custom port
moa dashboard --port 8080
```

## File Structure
```
src/
├── dashboard-server.ts     # Backend server
├── dashboard/
│   ├── index.html         # Dashboard UI
│   └── dashboard.js       # Frontend logic
└── demo-dashboard.ts      # Demo data generator
```

## Development

### Adding New Charts
1. Initialize chart in `initializeCharts()`
2. Update chart in corresponding update method
3. Add HTML canvas element in `index.html`

### Custom Metrics
1. Extend `DashboardData` interface
2. Update server data collection
3. Add frontend display logic

### Styling
- CSS variables for easy theming
- Responsive grid layout
- Glass morphism design
- Smooth animations

## Demo Mode

Generate sample data for testing:

```bash
npm run demo-dashboard
```

This creates:
- 10 sample experiment entries
- Mixed success/failure results
- Varied performance metrics
- Complete experiment summary

## Troubleshooting

### Dashboard Won't Connect
1. Check if server is running: `http://localhost:3000/health`
2. Verify WebSocket support in browser
3. Check firewall/proxy settings

### No Data Showing
1. Ensure `logs/` directory exists
2. Run experiments or demo data
3. Check browser console for errors

### File Watching Issues
- On some systems, file watching may fall back to polling
- Check server logs for "polling fallback" message
- Data will still update, but with 5-second delay

## Browser Support

- **Chrome/Edge**: Full support
- **Firefox**: Full support
- **Safari**: Full support
- **Mobile browsers**: Responsive design

## Performance

- **WebSocket**: < 1ms update latency
- **Charts**: Smooth 60fps animations
- **Memory**: Efficient data handling
- **Bandwidth**: Minimal update payloads
