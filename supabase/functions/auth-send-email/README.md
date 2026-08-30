# 腾讯企业邮认证邮件转发函数

这个函数供 Supabase 的 **Send Email Auth Hook** 调用。它验证 Supabase 的 webhook 签名，通过腾讯企业邮 SMTP 发送认证邮件，并为每封邮件生成唯一、符合 RFC 5322 格式的 `Message-ID`。

它不会修改应用前端、数据库或现有企业邮箱的日常收发。

## 部署前配置

在 Supabase Edge Function Secrets 中设置以下值，所有密码与 webhook secret 都不能提交到仓库：

```text
SEND_EMAIL_HOOK_SECRET=v1,whsec_...  # 在 Authentication → Auth Hooks 创建 Hook 时生成
SMTP_HOST=smtp.exmail.qq.com         # 若已验证海外节点可改为 hwsmtp.exmail.qq.com
SMTP_PORT=465
SMTP_USERNAME=zhanglixun@susense.cn
SMTP_PASSWORD=腾讯企业邮客户端授权码
SMTP_FROM=zhanglixun@susense.cn
SMTP_SENDER_NAME=主题乐园
```

部署函数时必须关闭 JWT 验证；函数不会接受未通过 `SEND_EMAIL_HOOK_SECRET` 校验的请求。

部署后，在 Supabase Dashboard 的 **Authentication → Hooks → Send Email** 中：

1. 选择 HTTPS Hook。
2. 填入 `https://qgayulskukbqaygixvim.supabase.co/functions/v1/auth-send-email`。
3. 生成 webhook secret，并将其作为 `SEND_EMAIL_HOOK_SECRET` 保存。

## 验收

分别请求一封 QQ 邮箱与 Gmail 邮箱的重置密码邮件：

1. QQ 邮箱应正常收到邮件。
2. Gmail 不应再产生 `Missing a valid Message-ID header` 退信。
3. 在 Gmail 的“显示原始邮件”中确认 `Message-ID: <...@susense.cn>` 存在且每封不同。
