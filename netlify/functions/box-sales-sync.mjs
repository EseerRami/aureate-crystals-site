import {createClient} from '@supabase/supabase-js';
import Stripe from 'stripe';
import {syncBoxSales} from '../lib/box-sync.mjs';
export const config={schedule:'*/15 * * * *'};
export default async()=>{
 if(!process.env.BOX_STRIPE_SECRET_KEY)return new Response('Box Stripe unavailable',{status:503});
 const db=createClient(process.env.BOX_SUPABASE_URL,process.env.BOX_SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
 try{return Response.json(await syncBoxSales(db,new Stripe(process.env.BOX_STRIPE_SECRET_KEY,{timeout:9000,maxNetworkRetries:0})));}
 catch(e){console.error('Box scheduled sync failed',e.code||e.type||e.name);return new Response('Box sync failed',{status:503});}
};
