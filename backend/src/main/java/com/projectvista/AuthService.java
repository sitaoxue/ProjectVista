package com.projectvista;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AuthService {
    private static final String SESSION = "pv_session";
    private static final Duration SESSION_AGE = Duration.ofHours(8);
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{43}");
    private final AccountMapper accounts;
    private final SecureRandom random = new SecureRandom();
    private final Pbkdf2PasswordEncoder passwords = Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8();
    private final String missingAccountHash = passwords.encode(UUID.randomUUID().toString());

    record Credentials(String account, String name, String email, String phone, String password, String confirmation) {}

    AuthService(AccountMapper accounts) {
        this.accounts = accounts;
    }

    void register(Credentials form) {
        var errors = new LinkedHashMap<String, String>();
        String name = clean(form.name());
        String email = Identity.normalize(form.email());
        String phone = Identity.phone(form.phone());
        String password = form.password();
        error(errors,"name",Identity.nameError(name));
        error(errors,"email",Identity.emailError(email));
        error(errors,"phone",Identity.phoneError(phone));
        error(errors,"password",passwordError(password));
        if (empty(form.confirmation())) errors.put("confirmation", "missingConfirmation");
        else if (!form.confirmation().equals(password)) errors.put("confirmation", "passwordMismatch");
        validate(errors);
        try {
            accounts.create(UUID.randomUUID().toString(), email, name, hash(password), phone, null, "", "user");
        } catch (DuplicateKeyException error) {
            if (accounts.byIdentity(email) == null && accounts.byPhone(phone) != null) {
                validate(Map.of("phone","duplicatePhone"));
            }
            throw new ApiFailure(409, Map.of("success", false, "code", "email_taken"));
        }
    }

    @Transactional
    public void login(Credentials form, HttpServletRequest request, HttpServletResponse response) {
        var errors = new LinkedHashMap<String, String>();
        String identity = Identity.normalize(form.account());
        if (identity.isEmpty()) errors.put("account", "missingAccount");
        if (empty(form.password())) errors.put("password", "missingPassword");
        validate(errors);

        String phone = Identity.phone(form.account());
        var account = Identity.phoneIdentity(phone) ? accounts.byPhone(phone) : null;
        if (account == null && identity.length() <= 254 && identity.chars().allMatch(value->value<128)) account=accounts.byIdentity(identity);
        String hash = account == null ? missingAccountHash : account.passwordHash();
        if (length(form.password()) > 128 || !passwords.matches(form.password(), hash) || account == null || !account.enabled())
            throw new ApiFailure(401, Map.of("success", false, "code", "invalid_credentials"));

        String existing = sessionHash(request);
        if (existing != null) accounts.deleteSession(existing);
        accounts.deleteExpiredSessions();
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        accounts.createSession(sha256(token), account.id());
        cookie(response, request, token, SESSION_AGE);
    }

    AccountMapper.Account actor(HttpServletRequest request) {
        String hash = sessionHash(request);
        var account = hash == null ? null : accounts.bySession(hash);
        if (account == null) throw new ApiFailure(401, "请先登录。");
        return account;
    }

    void logout(HttpServletRequest request, HttpServletResponse response) {
        String hash = sessionHash(request);
        if (hash != null) accounts.deleteSession(hash);
        cookie(response, request, "", Duration.ZERO);
    }

    private static void cookie(HttpServletResponse response, HttpServletRequest request, String value, Duration age) {
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(SESSION, value)
                .httpOnly(true).sameSite("Strict").secure(request.isSecure()).path("/").maxAge(age).build().toString());
    }

    private static String sessionHash(HttpServletRequest request) {
        if (request.getCookies() == null) return null;
        for (Cookie cookie : request.getCookies()) {
            if (SESSION.equals(cookie.getName()) && TOKEN.matcher(cookie.getValue()).matches())
                return sha256(cookie.getValue());
        }
        return null;
    }

    private static String sha256(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    static void validate(Map<String, String> errors) {
        if (!errors.isEmpty()) throw new ApiFailure(422, Map.of("success", false, "code", "validation", "errors", errors));
    }

    private static boolean empty(String value) { return value == null || value.isEmpty(); }
    static String clean(String value) { return value == null ? "" : value.strip(); }
    static int length(String value) { return value.codePointCount(0, value.length()); }
    String hash(String password) { return passwords.encode(password); }
    static String passwordError(String password) {
        if (empty(password)) return "missingPassword";
        return length(password) < 8 || length(password) > 128 ? "passwordLength" : null;
    }
    static void error(Map<String,String> errors,String field,String code) {
        if (code != null) errors.put(field,code);
    }
}
