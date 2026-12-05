import type { Metadata } from "next";
import Link from "next/link";
import { SetPasswordForm } from "./SetPasswordForm";
export const metadata:Metadata={title:"Set password"};
export default function ResetPasswordPage(){return <main className="auth-shell"><header className="topbar"><Link className="wordmark" href="/">SOFTFLIX</Link><span className="product-label">Assessment Platform</span></header><SetPasswordForm/><footer className="page-footer"><span>Softflix Assessment Platform</span><span>Secure account setup</span></footer></main>;}