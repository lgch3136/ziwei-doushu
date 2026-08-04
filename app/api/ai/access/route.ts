import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';

import { AI_ACCESS_COOKIE } from '@/lib/ai/request-guard';

export const runtime = 'nodejs';

function secureEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const expected = process.env.XUANSHU_AI_ACCESS_TOKEN?.trim() ?? '';
  const token = url.searchParams.get('token') ?? '';
  if (!expected || !token || !secureEqual(token, expected)) {
    return new Response('手机访问地址无效或已过期，请在 Mac 上点“玄枢开关”并重新复制手机地址。', {
      status: 403,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const nextPath = url.searchParams.get('next');
  const safePath = nextPath?.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/';
  const publicHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
    || request.headers.get('host')?.trim()
    || url.host;
  const publicProtocol = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
    || url.protocol.replace(':', '');
  const destination = new URL(safePath, `${publicProtocol}://${publicHost}`);
  const response = NextResponse.redirect(destination);
  response.cookies.set(AI_ACCESS_COOKIE, expected, {
    httpOnly: true,
    sameSite: 'strict',
    secure: publicProtocol === 'https',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
