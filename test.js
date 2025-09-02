#!/usr/bin/env node

// Simple test script to verify the Pipedrive MCP server works
// This simulates what Claude Desktop would do

import dotenv from 'dotenv';
dotenv.config();

async function testPipedriveAPI() {
  console.log('Testing Pipedrive MCP Server functionality...\n');
  
  const apiToken = process.env.PIPEDRIVE_API_TOKEN;
  if (!apiToken) {
    console.error('❌ PIPEDRIVE_API_TOKEN not found in environment');
    console.log('Please create a .env file with your Pipedrive API token');
    return;
  }

  console.log('✅ API Token found\n');

  // Import the client
  const { default: PipedriveClient } = await import('./src/pipedrive.js');
  const client = new PipedriveClient(apiToken);

  try {
    // Test 1: Get pipelines
    console.log('Test 1: Fetching pipelines...');
    const pipelines = await client.getPipelines();
    console.log(`✅ Found ${pipelines.length} pipeline(s)`);
    if (pipelines.length > 0) {
      console.log(`   First pipeline: ${pipelines[0].name} (ID: ${pipelines[0].id})`);
    }
    console.log();

    // Test 2: Get stages for first pipeline
    if (pipelines.length > 0) {
      const pipelineId = pipelines[0].id;
      console.log(`Test 2: Fetching stages for pipeline ${pipelineId}...`);
      const stages = await client.getStages(pipelineId);
      console.log(`✅ Found ${stages.length} stage(s)`);
      if (stages.length > 0) {
        console.log(`   Stages: ${stages.map(s => s.name).join(', ')}`);
      }
      console.log();
    }

    // Test 3: Get deals
    console.log('Test 3: Fetching open deals...');
    const deals = await client.getDeals({ 
      status: 'open',
      limit: 5 
    });
    console.log(`✅ Found ${deals.length} open deal(s)`);
    if (deals.length > 0) {
      console.log('   Sample deals:');
      deals.slice(0, 3).forEach(deal => {
        console.log(`   - ${deal.title} (${deal.value} ${deal.currency}) - ${deal.stage_name}`);
      });
    }
    console.log();

    // Test 4: Get activities
    console.log('Test 4: Fetching activities...');
    const activities = await client.getActivities({ 
      type: 'undone',
      limit: 5 
    });
    console.log(`✅ Found ${activities.length} pending activity(ies)`);
    console.log();

    // Test 5: Pipeline statistics
    if (pipelines.length > 0) {
      const pipelineId = pipelines[0].id;
      console.log(`Test 5: Getting pipeline statistics for pipeline ${pipelineId}...`);
      const stats = await client.getPipelineStats(pipelineId);
      console.log(`✅ Pipeline stats:`);
      console.log(`   - Total deals: ${stats.total_deals}`);
      console.log(`   - Total value: ${Object.entries(stats.currencies).map(([curr, val]) => `${val} ${curr}`).join(', ')}`);
      console.log(`   - Average days in stage: ${stats.avg_days_in_stage}`);
      console.log(`   - Deals without activities: ${stats.deals_without_activities}`);
      console.log();
    }

    // Test 6: AI Analysis (if configured)
    if (process.env.OPENAI_API_KEY && deals.length > 0) {
      console.log('Test 6: AI Analysis of deals...');
      try {
        const analysis = await client.analyzeDealHealth(deals.slice(0, 5), {
          model: 'gpt-4o-mini'
        });
        console.log(`✅ AI analysis completed for ${analysis.deals_analyzed} deals`);
        console.log('   Analysis preview:');
        console.log('   ' + analysis.analysis.substring(0, 200) + '...');
      } catch (error) {
        console.log(`⚠️  AI analysis skipped: ${error.message}`);
      }
      console.log();
    } else {
      console.log('Test 6: AI Analysis skipped (no OPENAI_API_KEY or no deals)\n');
    }

    console.log('✅ All tests completed successfully!');
    console.log('\nThe Pipedrive MCP server is ready to use with Claude Desktop.');
    console.log('Add it to your claude_desktop_config.json as shown in the README.');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('\nPlease check:');
    console.error('1. Your PIPEDRIVE_API_TOKEN is valid');
    console.error('2. You have access to the Pipedrive API');
    console.error('3. Your network connection is working');
  }
}

// Run the test
testPipedriveAPI();