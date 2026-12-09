package com.projectvista;

import java.util.Locale;
import java.util.regex.Pattern;

final class Identity {
    private static final Pattern MOBILE = Pattern.compile("1[3-9][0-9]{9}");
    private static final Pattern SYSTEM = Pattern.compile("SYS-[0-9a-fA-F-]{36}");
    private static final Pattern EMAIL = Pattern.compile(
            "[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@"
            + "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+");

    static String nameError(String name) {
        if (name.isEmpty()) return "missingName";
        return AuthService.length(name) > 30 ? "nameLength" : null;
    }

    static String emailError(String email) {
        if (email.isEmpty()) return "missingEmail";
        return email.length() > 254 || email.indexOf('@') > 64 || !EMAIL.matcher(email).matches() ? "invalidEmail" : null;
    }

    static String phoneError(String phone) {
        if (phone.isEmpty()) return "missingPhone";
        return MOBILE.matcher(phone).matches() ? null : "invalidPhone";
    }

    static String normalize(String value) { return AuthService.clean(value).toLowerCase(Locale.ROOT); }

    static String phone(String value) {
        String normalized = AuthService.clean(value);
        String system = normalized.toUpperCase(Locale.ROOT);
        if (SYSTEM.matcher(system).matches()) return "SYS-" + normalized.substring(4).toLowerCase(Locale.ROOT);
        return normalized.replaceAll("(?U)[\\s-]", "").replaceFirst("^\\+86", "");
    }

    static boolean phoneIdentity(String value) {
        return MOBILE.matcher(value).matches() || SYSTEM.matcher(value).matches();
    }

    private Identity() {}
}
