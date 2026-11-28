import * as leadsService from '../services/leads.service.js';

export async function createLead(req, res) {
  const result = await leadsService.createPublicLead(req.body);
  res.status(201).json(result);
}

export async function getLeads(req, res) {
  res.json(await leadsService.listLeads(req.query));
}

export async function getTodayLeads(_req, res) {
  res.json(await leadsService.getTodayLeads());
}

export async function getLeadById(req, res) {
  res.json(await leadsService.getLeadById(req.params.id));
}

export async function updateLead(req, res) {
  res.json(await leadsService.updateLead(req.params.id, req.body, req.user));
}

export async function addLeadNote(req, res) {
  const result = await leadsService.addLeadNote(req.params.id, req.body.text, req.user);
  res.status(201).json(result);
}
