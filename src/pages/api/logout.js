import {clearSession} from '../../lib/auth.mjs';export function POST({cookies,redirect}){clearSession(cookies);return redirect('/login',303)}
