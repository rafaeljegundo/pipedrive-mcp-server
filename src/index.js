#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import dotenv from 'dotenv';
import PipedriveClient from './pipedrive.js';

dotenv.config();

// Initialize Pipedrive client
const apiToken = process.env.PIPEDRIVE_API_TOKEN;
const baseUrl = process.env.PIPEDRIVE_BASE_URL || 'https://api.pipedrive.com';
const defaultPipelineId = parseInt(process.env.DEFAULT_PIPELINE_ID || '1');

if (!apiToken) {
  console.error('Error: PIPEDRIVE_API_TOKEN environment variable is required');
  process.exit(1);
}

const pipedrive = new PipedriveClient(apiToken, baseUrl);

// Create MCP server
const server = new Server(
  {
    name: 'pipedrive-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Tool definitions
const TOOLS = [
  {
    name: 'pipedrive_get_deals',
    description: 'Fetch deals from Pipedrive with various filters',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          description: 'Deal status: open, won, lost, deleted, all_not_deleted',
          enum: ['open', 'won', 'lost', 'deleted', 'all_not_deleted'],
          default: 'open'
        },
        pipeline_id: {
          type: 'number',
          description: 'Pipeline ID to filter by'
        },
        stage_id: {
          type: 'number',
          description: 'Stage ID to filter by'
        },
        user_id: {
          type: 'number',
          description: 'User (owner) ID to filter by'
        },
        filter_id: {
          type: 'number',
          description: 'Predefined filter ID to use'
        },
        limit: {
          type: 'number',
          description: 'Number of deals to return (max 500)',
          default: 100
        },
        sort: {
          type: 'string',
          description: 'Sort field and direction (e.g., "value DESC", "add_time ASC")'
        }
      }
    }
  },
  {
    name: 'pipedrive_get_deal',
    description: 'Get detailed information about a specific deal',
    inputSchema: {
      type: 'object',
      properties: {
        deal_id: {
          type: 'number',
          description: 'The ID of the deal to retrieve'
        }
      },
      required: ['deal_id']
    }
  },
  {
    name: 'pipedrive_get_activities',
    description: 'Fetch activities (tasks, calls, meetings, etc.) with filters',
    inputSchema: {
      type: 'object',
      properties: {
        deal_id: {
          type: 'number',
          description: 'Filter activities by deal ID'
        },
        user_id: {
          type: 'number',
          description: 'Filter activities by user ID'
        },
        type: {
          type: 'string',
          description: 'Activity status filter',
          enum: ['all', 'done', 'undone'],
          default: 'all'
        },
        limit: {
          type: 'number',
          description: 'Number of activities to return',
          default: 100
        }
      }
    }
  },
  {
    name: 'pipedrive_get_pipelines',
    description: 'Get list of all pipelines',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'pipedrive_get_stages',
    description: 'Get stages for a specific pipeline',
    inputSchema: {
      type: 'object',
      properties: {
        pipeline_id: {
          type: 'number',
          description: 'Pipeline ID to get stages for',
          default: defaultPipelineId
        }
      }
    }
  },
  {
    name: 'pipedrive_get_pipeline_stats',
    description: 'Get comprehensive statistics for a pipeline',
    inputSchema: {
      type: 'object',
      properties: {
        pipeline_id: {
          type: 'number',
          description: 'Pipeline ID to analyze',
          default: defaultPipelineId
        }
      }
    }
  },
  {
    name: 'pipedrive_analyze_deals',
    description: 'AI-powered analysis of deals for actionable insights (requires OpenAI API key)',
    inputSchema: {
      type: 'object',
      properties: {
        pipeline_id: {
          type: 'number',
          description: 'Pipeline ID to analyze'
        },
        stage_id: {
          type: 'number',
          description: 'Specific stage to analyze'
        },
        user_id: {
          type: 'number',
          description: 'Analyze deals for specific owner'
        },
        limit: {
          type: 'number',
          description: 'Maximum number of deals to analyze',
          default: 50
        },
        model: {
          type: 'string',
          description: 'AI model to use for analysis',
          default: 'gpt-4o-mini'
        }
      }
    }
  }
];

// Handle tool listing
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: TOOLS
  };
});

// Handle tool execution
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'pipedrive_get_deals': {
        const deals = await pipedrive.getDeals({
          status: args.status || 'open',
          pipelineId: args.pipeline_id || defaultPipelineId,
          stageId: args.stage_id,
          userId: args.user_id,
          filterId: args.filter_id,
          limit: args.limit || 100,
          sort: args.sort
        });
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                success: true,
                count: deals.length,
                deals: deals
              }, null, 2)
            }
          ]
        };
      }

      case 'pipedrive_get_deal': {
        if (!args.deal_id) {
          throw new Error('deal_id is required');
        }
        
        const deal = await pipedrive.getDeal(args.deal_id);
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                success: true,
                deal: deal
              }, null, 2)
            }
          ]
        };
      }

      case 'pipedrive_get_activities': {
        const activities = await pipedrive.getActivities({
          dealId: args.deal_id,
          userId: args.user_id,
          type: args.type || 'all',
          limit: args.limit || 100
        });
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                success: true,
                count: activities.length,
                activities: activities
              }, null, 2)
            }
          ]
        };
      }

      case 'pipedrive_get_pipelines': {
        const pipelines = await pipedrive.getPipelines();
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                success: true,
                count: pipelines.length,
                pipelines: pipelines
              }, null, 2)
            }
          ]
        };
      }

      case 'pipedrive_get_stages': {
        const pipelineId = args.pipeline_id || defaultPipelineId;
        const stages = await pipedrive.getStages(pipelineId);
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                success: true,
                pipeline_id: pipelineId,
                count: stages.length,
                stages: stages
              }, null, 2)
            }
          ]
        };
      }

      case 'pipedrive_get_pipeline_stats': {
        const pipelineId = args.pipeline_id || defaultPipelineId;
        const stats = await pipedrive.getPipelineStats(pipelineId);
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                success: true,
                stats: stats
              }, null, 2)
            }
          ]
        };
      }

      case 'pipedrive_analyze_deals': {
        // First fetch the deals
        const deals = await pipedrive.getDeals({
          status: 'open',
          pipelineId: args.pipeline_id || defaultPipelineId,
          stageId: args.stage_id,
          userId: args.user_id,
          limit: args.limit || 50
        });

        if (deals.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  success: true,
                  message: 'No deals found with the specified criteria'
                }, null, 2)
              }
            ]
          };
        }

        // Analyze with AI
        const analysis = await pipedrive.analyzeDealHealth(deals, {
          model: args.model
        });
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                success: true,
                analysis: analysis
              }, null, 2)
            }
          ]
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            success: false,
            error: error.message
          }, null, 2)
        }
      ],
      isError: true
    };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Pipedrive MCP Server running on stdio');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});