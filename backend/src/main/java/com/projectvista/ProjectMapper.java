package com.projectvista;

import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
interface ProjectMapper {
    String SUMMARY = """
            SELECT p.id, p.name, p.customer, p.description, p.owner_id AS ownerId,
                DATE_FORMAT(p.updated_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS updatedAt,
                o.name AS ownerName, m.role AS myRole, p.project_type AS type, p.stage, p.status
            FROM pv_project p JOIN pv_project_member m ON p.id = m.project_id
            JOIN pv_user o ON o.id = p.owner_id WHERE m.user_id = #{actorId}
            """;

    record Project(String id, String name, String customer, String description, String ownerId,
                   String updatedAt, String ownerName, String myRole, String type, String stage, String status) {}
    record Member(String userId, String role, String joinedAt) {}
    record Person(String id, String account, String name) {}

    @Select(SUMMARY + " ORDER BY p.updated_at DESC, p.id")
    List<Project> list(String actorId);

    @Select(SUMMARY + " AND p.id = #{projectId}")
    Project accessible(String actorId, String projectId);

    @Select("""
            SELECT user_id AS userId, role, DATE_FORMAT(joined_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS joinedAt
            FROM pv_project_member WHERE project_id = #{projectId} ORDER BY role = 'owner' DESC, joined_at, user_id
            """)
    List<Member> members(String projectId);

    @Select("""
            SELECT u.id, COALESCE(u.account,u.email) AS account, u.name FROM pv_user u JOIN pv_project_member m ON m.user_id = u.id
            WHERE m.project_id = #{projectId} ORDER BY u.name, u.id
            """)
    List<Person> people(String projectId);

    @Select("""
            SELECT u.id, COALESCE(u.account,u.email) AS account, u.name FROM pv_user u WHERE u.enabled = TRUE AND NOT EXISTS (
                SELECT 1 FROM pv_project_member m WHERE m.project_id = #{projectId} AND m.user_id = u.id
            ) ORDER BY u.name, u.id
            """)
    List<Person> candidates(String projectId);

    @Insert("""
            INSERT INTO pv_project (id, name, customer, description, owner_id, project_type, stage, status)
            VALUES (#{id}, #{name}, #{customer}, #{description}, #{ownerId}, #{type}, #{stage}, #{status})
            """)
    void create(String id, String name, String customer, String description, String ownerId, String type, String stage, String status);

    @Insert("INSERT INTO pv_project_member (project_id, user_id, role) VALUES (#{projectId}, #{ownerId}, 'owner')")
    void addOwner(String projectId, String ownerId);

    @Update("""
            UPDATE pv_project SET name=#{name}, customer=#{customer}, description=#{description}, project_type=#{type}, stage=#{stage}, status=#{status}, updated_at=UTC_TIMESTAMP(3)
            WHERE id=#{projectId} AND owner_id=#{actorId}
            """)
    void update(String projectId, String actorId, String name, String customer, String description, String type, String stage, String status);

    @Insert("""
            INSERT INTO pv_project_member (project_id, user_id, role)
            SELECT #{projectId}, id, #{role} FROM pv_user WHERE id=#{userId} AND enabled=TRUE
            """)
    int addMember(String projectId, String userId, String role);

    @Update("""
            UPDATE pv_project_member SET role=#{role} WHERE project_id=#{projectId} AND user_id=#{userId} AND role<>'owner'
            """)
    int updateMember(String projectId, String userId, String role);

    @Delete("DELETE FROM pv_project_member WHERE project_id=#{projectId} AND user_id=#{userId} AND role<>'owner'")
    int removeMember(String projectId, String userId);
}
