import dotenv from 'dotenv';
dotenv.config();

class PipedriveClient {
  constructor(apiToken, baseUrl = 'https://api.pipedrive.com') {
    if (!apiToken) {
      throw new Error('Pipedrive API token is required');
    }
    this.apiToken = apiToken;
    this.baseUrl = baseUrl;
  }

  async request(endpoint, params = {}) {
    const url = new URL(`${this.baseUrl}/api/v2/${endpoint}`);
    url.searchParams.append('api_token', this.apiToken);
    
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        url.searchParams.append(key, value);
      }
    });

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(`Pipedrive API error: ${data.error || response.statusText}`);
    }

    return data;
  }

  async getDeals(options = {}) {
    const {
      status = 'open',
      pipelineId,
      stageId,
      userId,
      filterId,
      limit = 500,
      start = 0,
      sort
    } = options;

    const params = {
      status,
      limit,
      start
    };

    if (pipelineId) params.pipeline_id = pipelineId;
    if (stageId) params.stage_id = stageId;
    if (userId) params.user_id = userId;
    if (filterId) params.filter_id = filterId;
    if (sort) params.sort = sort;

    const response = await this.request('deals', params);
    const deals = response.data || [];

    // Enrich with stage names if pipeline specified
    if (pipelineId && deals.length > 0) {
      const stages = await this.getStages(pipelineId);
      const stageMap = Object.fromEntries(stages.map(s => [s.id, s.name]));
      
      return deals.map(deal => this.enrichDeal(deal, stageMap));
    }

    return deals.map(deal => this.enrichDeal(deal));
  }

  async getDeal(dealId) {
    const response = await this.request(`deals/${dealId}`);
    const deal = response.data;

    if (deal.pipeline_id) {
      const stages = await this.getStages(deal.pipeline_id);
      const stageMap = Object.fromEntries(stages.map(s => [s.id, s.name]));
      return this.enrichDeal(deal, stageMap);
    }

    return this.enrichDeal(deal);
  }

  enrichDeal(deal, stageMap = {}) {
    const now = Date.now();
    const stageChangeTime = deal.stage_change_time ? new Date(deal.stage_change_time).getTime() : now;
    
    return {
      id: deal.id,
      title: deal.title || 'Untitled',
      value: deal.value || 0,
      currency: deal.currency || 'USD',
      status: deal.status,
      
      // Organization & People
      org_name: deal.org?.name || deal.org_name || null,
      org_id: deal.org?.value || deal.org_id || null,
      person_name: deal.person?.name || deal.person_name || null,
      person_id: deal.person?.value || deal.person_id || null,
      
      // Owner
      owner_name: deal.owner?.name || deal.owner_name || 'Unassigned',
      owner_id: deal.owner?.id || deal.user_id || null,
      
      // Pipeline & Stage
      pipeline_id: deal.pipeline_id,
      stage_id: deal.stage_id,
      stage_name: stageMap[deal.stage_id] || `Stage ${deal.stage_id}`,
      stage_order_nr: deal.stage_order_nr,
      
      // Dates
      add_time: deal.add_time,
      update_time: deal.update_time,
      stage_change_time: deal.stage_change_time,
      expected_close_date: deal.expected_close_date,
      close_time: deal.close_time,
      won_time: deal.won_time,
      lost_time: deal.lost_time,
      
      // Activities
      last_activity_date: deal.last_activity_date,
      next_activity_date: deal.next_activity_date,
      next_activity_time: deal.next_activity_time,
      next_activity_subject: deal.next_activity_subject,
      next_activity_type: deal.next_activity_type,
      next_activity_note: deal.next_activity_note,
      
      // Metrics
      days_in_stage: Math.floor((now - stageChangeTime) / (1000 * 60 * 60 * 24)),
      probability: deal.probability || null,
      activities_count: deal.activities_count || 0,
      done_activities_count: deal.done_activities_count || 0,
      undone_activities_count: deal.undone_activities_count || 0,
      email_messages_count: deal.email_messages_count || 0,
      notes_count: deal.notes_count || 0,
      followers_count: deal.followers_count || 0,
      
      // Additional fields
      visible_to: deal.visible_to,
      lost_reason: deal.lost_reason,
      label: deal.label
    };
  }

  async getStages(pipelineId) {
    const response = await this.request('stages', { 
      pipeline_id: pipelineId 
    });
    return response.data || [];
  }

  async getPipelines() {
    const response = await this.request('pipelines');
    return response.data || [];
  }

  async getActivities(options = {}) {
    const {
      dealId,
      type = 'all', // all, done, undone
      userId,
      limit = 100,
      start = 0
    } = options;

    const params = {
      limit,
      start
    };

    if (dealId) params.deal_id = dealId;
    if (userId) params.user_id = userId;
    if (type !== 'all') params.done = type === 'done' ? 1 : 0;

    const response = await this.request('activities', params);
    return response.data || [];
  }

  async getPipelineStats(pipelineId) {
    const deals = await this.getDeals({ 
      pipelineId, 
      status: 'open' 
    });

    const stats = {
      pipeline_id: pipelineId,
      total_deals: deals.length,
      total_value: 0,
      currencies: {},
      stages: {},
      owners: {},
      avg_days_in_stage: 0,
      deals_without_activities: 0,
      overdue_activities: 0,
      deals_by_probability: {
        high: [], // >70%
        medium: [], // 30-70%
        low: [] // <30%
      }
    };

    let totalDaysInStage = 0;
    const now = new Date();

    deals.forEach(deal => {
      // Total value by currency
      if (!stats.currencies[deal.currency]) {
        stats.currencies[deal.currency] = 0;
      }
      stats.currencies[deal.currency] += deal.value;
      stats.total_value += deal.value;

      // By stage
      if (!stats.stages[deal.stage_name]) {
        stats.stages[deal.stage_name] = {
          count: 0,
          value: 0,
          deals: []
        };
      }
      stats.stages[deal.stage_name].count++;
      stats.stages[deal.stage_name].value += deal.value;
      stats.stages[deal.stage_name].deals.push({
        id: deal.id,
        title: deal.title,
        value: deal.value
      });

      // By owner
      if (!stats.owners[deal.owner_name]) {
        stats.owners[deal.owner_name] = {
          count: 0,
          value: 0
        };
      }
      stats.owners[deal.owner_name].count++;
      stats.owners[deal.owner_name].value += deal.value;

      // Activity metrics
      if (deal.undone_activities_count === 0 && !deal.next_activity_date) {
        stats.deals_without_activities++;
      }

      if (deal.next_activity_date && new Date(deal.next_activity_date) < now) {
        stats.overdue_activities++;
      }

      // Days in stage
      totalDaysInStage += deal.days_in_stage;

      // Probability grouping
      if (deal.probability !== null) {
        if (deal.probability > 70) {
          stats.deals_by_probability.high.push(deal);
        } else if (deal.probability >= 30) {
          stats.deals_by_probability.medium.push(deal);
        } else {
          stats.deals_by_probability.low.push(deal);
        }
      }
    });

    stats.avg_days_in_stage = deals.length > 0 
      ? Math.round(totalDaysInStage / deals.length) 
      : 0;

    return stats;
  }

  async analyzeDealHealth(deals, options = {}) {
    // This requires AI integration
    const apiKey = process.env.OPENAI_API_KEY;
    const baseURL = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
    
    if (!apiKey) {
      throw new Error('AI analysis requires OPENAI_API_KEY environment variable');
    }

    const systemPrompt = `You are a sales operations analyst. Analyze the provided deals and identify:
1. Deals needing immediate action (be specific about what action)
2. At-risk deals (with specific concerns)
3. Opportunities to advance or close
4. Overall pipeline health insights

Be concise and actionable. Focus on specific next steps.`;

    const dealsSummary = deals.map(d => ({
      title: d.title,
      value: `${d.value} ${d.currency}`,
      org: d.org_name,
      owner: d.owner_name,
      stage: d.stage_name,
      days_in_stage: d.days_in_stage,
      expected_close: d.expected_close_date,
      last_activity: d.last_activity_date,
      next_activity: d.next_activity_date,
      next_activity_subject: d.next_activity_subject,
      activities_pending: d.undone_activities_count,
      probability: d.probability
    }));

    const userPrompt = `Analyze these ${deals.length} deals and provide actionable insights:\n${JSON.stringify(dealsSummary, null, 2)}`;

    const response = await fetch(`${baseURL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: options.model || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.7,
        max_tokens: 1500
      })
    });

    const result = await response.json();
    
    if (!result.choices?.[0]?.message?.content) {
      throw new Error('No response from AI');
    }

    return {
      analysis: result.choices[0].message.content,
      deals_analyzed: deals.length,
      timestamp: new Date().toISOString()
    };
  }
}

export default PipedriveClient;