import * as leadsService from '../services/leads.service.js';

export async function createLead(req, res) {
  const result = await leadsService.createPublicLead(req.body);
  res.status(201).json(result);
}
