import {handleApi} from '../api.mjs';
import {hostedDatabase} from '../hosted-db.mjs';

let database;
export default {
  async fetch(request) {
    const url=new URL(request.url);
    // Vercel rewrites the public /api/... path to this single function.
    const endpoint=url.searchParams.get('_oris_route');
    if (endpoint!==null) {
      url.pathname='/api/'+endpoint.replace(/^\/+/, '');
      url.searchParams.delete('_oris_route');
      request=new Request(url,request);
    }
    if (!process.env.DATABASE_URL || !process.env.APP_SECRET) {
      return Response.json({error:'server'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
    database ??= hostedDatabase(process.env.DATABASE_URL);
    return handleApi(request,{
      DB:database,APP_SECRET:process.env.APP_SECRET,
      GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET:process.env.GOOGLE_CLIENT_SECRET,
      GOOGLE_REDIRECT_URI:process.env.GOOGLE_REDIRECT_URI
    });
  }
};
