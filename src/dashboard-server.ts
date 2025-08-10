/**
 * 🖥️ MOA DASHBOARD SERVER
 * 
 * Real-time web dashboard for monitoring MoA experiments
 */

import express, { Request, Response } from 'express';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { readFile, readdir, watch } from 'fs/promises';
import { existsSync, watchFile } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ExperimentLogEntry } from './logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface DashboardData {
  experiments: ExperimentSummary[];
  currentExperiment?: ExperimentStatus;
  realtimeUpdates: ExperimentLogEntry[];
  systemStatus: SystemStatus;
}

interface ExperimentSummary {
  id: string;
  startTime: string;
  endTime?: string;
  status: 'running' | 'completed' | 'failed';
  totalPrompts: number;
  completedPrompts: number;
  successRate: number;
  totalCost: number;
  budgetLimit: number;
  estimatedTimeRemaining?: string;
}

interface ExperimentStatus {
  id: string;
  currentCondition: string;
  currentCombo: string;
  currentDifficulty: string;
  progress: number;
  recentEntries: any[];
  performance: {
    avgDurationMs: number;
    avgTokens: number;
    avgCost: number;
  };
}

interface SystemStatus {
  apiConnectivity: boolean;
  cacheStats: {
    hits: number;
    misses: number;
    hitRate: number;
  };
  modelStatus: Record<string, 'online' | 'offline' | 'unknown'>;
}

export class DashboardServer {
  private app: express.Application;
  private server: any;
  private wss: WebSocketServer;
  private clients: Set<any> = new Set();
  private currentData: DashboardData;
  private port: number;

  constructor(port: number = 3000) {
    this.port = port;
    this.app = express();
    this.server = createServer(this.app);
    this.wss = new WebSocketServer({ server: this.server });
    
    this.currentData = {
      experiments: [],
      realtimeUpdates: [],
      systemStatus: {
        apiConnectivity: true,
        cacheStats: { hits: 0, misses: 0, hitRate: 0 },
        modelStatus: {}
      }
    };

    this.setupExpress();
    this.setupWebSocket();
    this.setupFileWatching();
  }

  private setupExpress() {
    // Serve static files from dashboard directory
    this.app.use(express.static(path.join(__dirname, 'dashboard')));
    
    // API endpoints
    this.app.get('/api/data', (req: Request, res: Response) => {
      res.json(this.currentData);
    });

    this.app.get('/api/experiments', async (req: Request, res: Response) => {
      try {
        const experiments = await this.loadExperiments();
        res.json(experiments);
      } catch (error) {
        res.status(500).json({ error: 'Failed to load experiments' });
      }
    });

    this.app.get('/api/experiment/:id', async (req: Request, res: Response) => {
      try {
        const experiment = await this.loadExperimentDetails(req.params.id);
        res.json(experiment);
      } catch (error) {
        res.status(404).json({ error: 'Experiment not found' });
      }
    });

    this.app.get('/api/experiment/:id/logs', async (req: Request, res: Response) => {
      try {
        const logs = await this.loadExperimentLogs(req.params.id);
        res.json(logs);
      } catch (error) {
        res.status(404).json({ error: 'Logs not found' });
      }
    });

    // Health check
    this.app.get('/health', (req: Request, res: Response) => {
      res.json({ status: 'ok', timestamp: new Date().toISOString() });
    });
  }

  private setupWebSocket() {
    this.wss.on('connection', (ws: any) => {
      console.log('📱 Dashboard client connected');
      this.clients.add(ws);

      // Send initial data
      ws.send(JSON.stringify({
        type: 'initial',
        data: this.currentData
      }));

      ws.on('close', () => {
        console.log('📱 Dashboard client disconnected');
        this.clients.delete(ws);
      });

      ws.on('error', (error: any) => {
        console.error('📱 WebSocket error:', error);
        this.clients.delete(ws);
      });
    });
  }

  private async setupFileWatching() {
    const logsDir = 'logs';
    
    if (!existsSync(logsDir)) {
      console.log('📁 Creating logs directory for monitoring...');
      await import('fs/promises').then(fs => fs.mkdir(logsDir, { recursive: true }));
    }

    try {
      // Watch for new files and changes
      const watcher = watch(logsDir);
      
      console.log('👁️ Watching logs directory for changes...');
      
      for await (const event of watcher) {
        if (event.filename?.endsWith('.jsonl')) {
          console.log(`📝 Log file changed: ${event.filename}`);
          await this.updateFromLogs();
          this.broadcastUpdate();
        } else if (event.filename?.endsWith('_summary.json')) {
          console.log(`📊 Summary file changed: ${event.filename}`);
          await this.updateFromSummaries();
          this.broadcastUpdate();
        }
      }
    } catch (error) {
      console.warn('⚠️ File watching not available, using polling fallback');
      this.setupPolling();
    }
  }

  private setupPolling() {
    // Fallback to polling every 5 seconds
    setInterval(async () => {
      await this.updateFromLogs();
      await this.updateFromSummaries();
      this.broadcastUpdate();
    }, 5000);
  }

  private async loadExperiments(): Promise<ExperimentSummary[]> {
    const logsDir = 'logs';
    if (!existsSync(logsDir)) return [];

    try {
      const files = await readdir(logsDir);
      const summaryFiles = files.filter(f => f.endsWith('_summary.json'));
      
      const experiments: ExperimentSummary[] = [];
      
      for (const file of summaryFiles) {
        try {
          const content = await readFile(path.join(logsDir, file), 'utf8');
          const summary = JSON.parse(content);
          
          experiments.push({
            id: summary.experimentId,
            startTime: summary.startTime,
            endTime: summary.endTime,
            status: summary.endTime ? 'completed' : 'running',
            totalPrompts: summary.totalPrompts,
            completedPrompts: summary.completedPrompts,
            successRate: summary.successRate,
            totalCost: summary.totalCostUSD,
            budgetLimit: summary.budgetLimitUSD
          });
        } catch (error) {
          console.warn(`⚠️ Failed to parse summary file ${file}:`, error);
        }
      }
      
      return experiments.sort((a, b) => 
        new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
      );
    } catch (error) {
      console.error('❌ Failed to load experiments:', error);
      return [];
    }
  }

  private async loadExperimentDetails(id: string): Promise<any> {
    const summaryFile = `logs/${id}_summary.json`;
    if (!existsSync(summaryFile)) {
      throw new Error('Experiment not found');
    }

    const content = await readFile(summaryFile, 'utf8');
    return JSON.parse(content);
  }

  private async loadExperimentLogs(id: string): Promise<any[]> {
    const logFile = `logs/${id}.jsonl`;
    if (!existsSync(logFile)) {
      throw new Error('Log file not found');
    }

    const content = await readFile(logFile, 'utf8');
    const lines = content.trim().split('\n').filter(line => line.trim());
    
    return lines.map(line => {
      try {
        return JSON.parse(line);
      } catch (error) {
        return null;
      }
    }).filter(Boolean);
  }

  private async updateFromLogs() {
    try {
      const experiments = await this.loadExperiments();
      this.currentData.experiments = experiments;

      // Update current experiment if running
      const runningExperiment = experiments.find(e => e.status === 'running');
      if (runningExperiment) {
        const logs = await this.loadExperimentLogs(runningExperiment.id);
        this.currentData.realtimeUpdates = logs.slice(-10); // Last 10 entries
        
        // Calculate current status
        if (logs.length > 0) {
          const recent = logs.slice(-5);
          this.currentData.currentExperiment = {
            id: runningExperiment.id,
            currentCondition: recent[recent.length - 1]?.condition || 'unknown',
            currentCombo: recent[recent.length - 1]?.combo || 'unknown',
            currentDifficulty: recent[recent.length - 1]?.difficulty || 'unknown',
            progress: (runningExperiment.completedPrompts / runningExperiment.totalPrompts) * 100,
            recentEntries: recent,
            performance: {
              avgDurationMs: recent.reduce((sum, e) => sum + (e.totalDurationMs || 0), 0) / recent.length,
              avgTokens: recent.reduce((sum, e) => sum + (e.totalTokens || 0), 0) / recent.length,
              avgCost: recent.reduce((sum, e) => sum + (e.estimatedCostUSD || 0), 0) / recent.length
            }
          };
        }
      }
    } catch (error) {
      console.error('❌ Failed to update from logs:', error);
    }
  }

  private async updateFromSummaries() {
    // This is called by updateFromLogs, so we don't need to duplicate
  }

  private broadcastUpdate() {
    const message = JSON.stringify({
      type: 'update',
      data: this.currentData,
      timestamp: new Date().toISOString()
    });

    this.clients.forEach(client => {
      try {
        client.send(message);
      } catch (error) {
        console.warn('⚠️ Failed to send update to client:', error);
        this.clients.delete(client);
      }
    });
  }

  async start() {
    // Initial data load
    await this.updateFromLogs();
    
    this.server.listen(this.port, () => {
      console.log(`🖥️ Dashboard server running on http://localhost:${this.port}`);
      console.log(`📊 Real-time experiment monitoring active`);
    });
  }

  async stop() {
    this.wss.close();
    this.server.close();
    console.log('🖥️ Dashboard server stopped');
  }
}

// Start server if this file is run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  const server = new DashboardServer();
  server.start().catch(console.error);
  
  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down dashboard server...');
    await server.stop();
    process.exit(0);
  });
}
