package com.projectvista;

import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
interface AccountMapper {
    String ACCOUNT = "u.id, u.email, u.name, u.password_hash AS passwordHash, u.enabled, "
            + "DATE_FORMAT(u.created_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt, "
            + "COALESCE(u.account,u.email) AS account, u.phone, u.phone_generated AS phoneGenerated, u.department, u.role";

    record Account(String id, String email, String name, String passwordHash, boolean enabled, String createdAt,
                   String account, String phone, boolean phoneGenerated, String department, String role) {
        PublicAccount publicAccount() {
            return new PublicAccount(id, account, email, name, department, role, enabled, createdAt, phone, phoneGenerated);
        }
    }

    record PublicAccount(String id, String account, String email, String name, String department,
                         String role, boolean enabled, String createdAt, String phone, boolean phoneGenerated) {}
    record Audit(String id, String actor, String action, String target, String at, String result) {}

    @Select("SELECT " + ACCOUNT + " FROM pv_user u WHERE u.email = #{identity} OR u.account = #{identity}")
    Account byIdentity(String identity);

    @Select("SELECT " + ACCOUNT + " FROM pv_user u WHERE u.phone = #{phone}")
    Account byPhone(String phone);

    @Select("SELECT " + ACCOUNT + " FROM pv_user u WHERE u.id = #{id}")
    Account byId(String id);

    @Select("SELECT " + ACCOUNT + " FROM pv_user u ORDER BY u.created_at, u.id")
    List<Account> users();

    @Select("SELECT " + ACCOUNT + " FROM pv_session s JOIN pv_user u ON u.id = s.user_id "
            + "WHERE s.token_hash = #{tokenHash} AND s.expires_at > UTC_TIMESTAMP(3) AND u.enabled = TRUE")
    Account bySession(String tokenHash);

    @Select("SELECT id FROM pv_user WHERE role='admin' AND enabled=TRUE ORDER BY id FOR UPDATE")
    List<String> lockAdmins();

    @Insert("""
        INSERT INTO pv_user (id,email,name,password_hash,phone,account,department,role)
        VALUES (#{id},#{email},#{name},#{passwordHash},#{phone},#{account},#{department},#{role})
        """)
    void create(String id, String email, String name, String passwordHash, String phone, String account,
                String department, String role);

    @Update("""
        UPDATE pv_user SET email=#{email}, name=#{name}, account=#{account}, phone=#{phone},
            phone_generated=#{phoneGenerated}, department=#{department}, role=#{role} WHERE id=#{id}
        """)
    void edit(String id, String account, String email, String name, String phone, boolean phoneGenerated,
              String department, String role);

    @Update("UPDATE pv_user SET enabled=#{enabled} WHERE id=#{id}")
    void status(String id, boolean enabled);

    @Update("UPDATE pv_user SET password_hash=#{hash} WHERE id=#{id}")
    void password(String id, String hash);

    @Update("""
        UPDATE pv_user SET phone=CONCAT('SYS-',id), phone_generated=TRUE
        WHERE phone IS NULL OR phone=''
        """)
    void backfillPhones();

    @Insert("INSERT INTO pv_session (token_hash, user_id, expires_at) VALUES (#{tokenHash}, #{userId}, UTC_TIMESTAMP(3) + INTERVAL 8 HOUR)")
    void createSession(String tokenHash, String userId);

    @Delete("DELETE FROM pv_session WHERE token_hash = #{tokenHash}")
    void deleteSession(String tokenHash);

    @Delete("DELETE FROM pv_session WHERE user_id = #{userId}")
    void deleteUserSessions(String userId);

    @Delete("DELETE FROM pv_session WHERE expires_at <= UTC_TIMESTAMP(3) LIMIT 200")
    void deleteExpiredSessions();

    @Insert("INSERT INTO pv_audit (id,actor,action,target) VALUES (#{id},#{actor},#{action},#{target})")
    void audit(String id,String actor,String action,String target);

    @Select("""
        SELECT id,actor,action,target,DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s.%fZ') AS at,'成功' AS result
        FROM pv_audit ORDER BY created_at DESC LIMIT 500
        """)
    List<Audit> auditLog();
}
